import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { isolatedDatabase } from './database.ts';
import { migrate } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed.ts';
import { createAuthService } from '../src/auth/service.ts';
import { passwordResetService } from '../src/auth/password-reset.ts';
import { bootstrapOwner } from '../src/auth/bootstrap.ts';
import { createOrderService } from '../src/checkout/orders.ts';
import { orderManagement } from '../src/checkout/management.ts';
import { walletService } from '../src/payments/service.ts';
import { readMailConfig, deliverableEmail, disabledMail, type MailConfig } from '../src/email/config.ts';
import { enqueueMail } from '../src/email/outbox.ts';
import { dispatchMail, type MailSender } from '../src/email/worker.ts';
import { renderMail, resetToken } from '../src/email/templates.ts';
import { adminManagement } from '../src/admin-users.ts';
import { createApp } from '../src/app.ts';
import type { PaymentConfig } from '../src/payments/config.ts';
let f: Awaited<ReturnType<typeof isolatedDatabase>>, customer: string, admin: string;
const config: MailConfig = { enabled:true,origin:'https://aura.example.com',host:'smtp.example.com',port:465,secure:true,user:'sender@example.com',password:'test-only',from:'sender@example.com',resetKey:'a'.repeat(64) };
const account = { email:'customer@example.com',fullName:'Khách <script>alert(1)</script>',phone:'0901234567',password:'Mail!1234',shippingAddress:{address:'123 QA',ward:'QA',province:'TP HCM'} };
const sku = '00000000-0000-4000-8000-000000000004';
const orderInput = (paymentMethod='cod') => ({requestId:randomUUID(),receiptToken:randomBytes(32).toString('hex'),items:[{skuId:sku,quantity:1}],shippingMethod:'standard',paymentMethod,expectedTotal:10050000,expectedPrices:[{skuId:sku,price:10000000}],customer:{fullName:account.fullName,phone:account.phone,email:'spoof@example.com'},shippingAddress:account.shippingAddress});
const count = async (key:string) => Number((await f.db.query<{n:number}>('SELECT COUNT(*) AS n FROM email_outbox WHERE dedupe_key=@arg1',[key])).rows[0]!.n);
const latestReset = async (email=account.email, kind='customer') => (await f.db.query<{id:string;token_hash:string}>(`SELECT TOP (1) r.id,r.token_hash FROM password_resets r JOIN ${kind==='admin'?'admin_users':'customers'} a ON a.id=r.account_id WHERE a.email=@arg1 AND r.principal=@arg2 ORDER BY r.created_at DESC`,[email,kind])).rows[0]!;
const tokenOf = (id:string) => `${id}.${resetToken(id,config.resetKey!)}`;
before(async()=>{ f=await isolatedDatabase(); await migrate(f.db);await seedDemo(f.db,{ALLOW_DEMO_SEED:'true'});await f.db.query('UPDATE inventory_skus SET on_hand=1000');const auth=createAuthService(f.db);await auth.register(account);customer=(await auth.login('customer',account.email,account.password)).token;await bootstrapOwner(f.db,'admin@example.com','Admin','Admin!123');admin=(await auth.login('admin','admin@example.com','Admin!123')).token; });
after(async()=>{await f?.cleanup();});

test('SMTP config fails closed, forbids ambiguous secrets and internal addresses',()=>{
 assert.equal(readMailConfig({},config.origin).enabled,false);
 for(const address of ['a@zalo.aura.invalid','owner@aura.local','a@example.test','a\r\nbcc:b@example.com'])assert.equal(deliverableEmail(address),false);
 const env={MAIL_ENABLED:'true',SMTP_HOST:'smtp.gmail.com',SMTP_USER:'sender@gmail.com',MAIL_FROM:'sender@gmail.com',SMTP_PASSWORD:'app-password',MAIL_RESET_KEY:'a'.repeat(64)};
 assert.equal(readMailConfig(env,config.origin).port,465);
 for(const change of [{MAIL_ENABLED:'bad'},{SMTP_PORT:'0'},{SMTP_PASSWORD_FILE:'x'},{MAIL_RESET_KEY:'weak'},{MAIL_FROM:'injection\r\n@example.com'}])assert.throws(()=>readMailConfig({...env,...change},config.origin));
});
test('registration welcomes once; transaction rollback sends nothing and template escapes customer input',async()=>{
 const row=(await f.db.query<{id:string;payload:string}>('SELECT id,payload FROM email_outbox WHERE template=\'welcome\' AND recipient=@arg1',[account.email])).rows;
 assert.equal(row.length,1);const mail=renderMail('welcome',JSON.parse(row[0]!.payload),config);assert.ok(!mail.html.includes('<script>'));assert.ok(mail.html.includes('&lt;script&gt;'));
 await assert.rejects(createAuthService(f.db).register(account),{code:'EMAIL_EXISTS'});
 assert.equal((await f.db.query('SELECT id FROM email_outbox WHERE template=\'welcome\' AND recipient=@arg1',[account.email])).rows.length,1);
 const key='rollback:'+randomUUID();await assert.rejects(f.db.transaction(async tx=>{await enqueueMail(tx,key,account.email,'welcome',{name:'Rollback'});throw Error('rollback');}));assert.equal(await count(key),0);
});
test('placing/retrying order and admin confirmation enqueue one email each; recipient comes from account',async()=>{
 const input=orderInput(),svc=createOrderService(f.db),first=await svc.create(input,customer),retry=await svc.create(input,customer);
 assert.equal(retry.replayed,true);assert.equal(await count(`order_received:${first.order.id.toLowerCase()}`),1);
 const row=(await f.db.query<{recipient:string}>('SELECT recipient FROM email_outbox WHERE dedupe_key=@arg1',[`order_received:${first.order.id.toLowerCase()}`])).rows[0]!;assert.equal(row.recipient,account.email);
 await orderManagement(f.db).update(true,admin,first.order.id,{kind:'status',target:'PROCESSING',revision:0,note:'Confirm'});
 assert.equal(await count(`order_confirmed:${first.order.id.toLowerCase()}`),1);assert.equal(await count(`payment_receipt:${first.order.id.toLowerCase()}`),0);
});
test('COD bill is created only after delivered payment is recorded',async()=>{
 const o=(await createOrderService(f.db).create(orderInput(),customer)).order;let revision=0;
 for(const target of ['PROCESSING','SHIPPED','DELIVERED']){const result=await orderManagement(f.db).update(true,admin,o.id,{revision,kind:'status',target,note:'QA'});revision=result.revision;}
 assert.equal(await count(`payment_receipt:${o.id.toLowerCase()}`),0);
 await orderManagement(f.db).update(true,admin,o.id,{revision,kind:'payment',target:'PAID',note:'Received COD'});
 const row=(await f.db.query<{payload:string}>('SELECT payload FROM email_outbox WHERE dedupe_key=@arg1',[`payment_receipt:${o.id.toLowerCase()}`])).rows[0]!;const p=JSON.parse(row.payload);assert.equal(p.paymentStatus,'PAID');assert.equal(p.sandbox,false);const mail=renderMail('payment_receipt',p,config);assert.equal(mail.attachments.length,1);assert.ok(mail.text.includes('10.050.000'));assert.ok(mail.text.includes('Tạm tính: 11.000.000'));assert.ok(mail.text.includes('Giảm giá: 1.000.000'));assert.ok(mail.html.includes('Phiếu thanh toán'));
});
test('verified wallet settlement and duplicate callbacks enqueue one clearly marked sandbox bill',async()=>{
 const payments:PaymentConfig={mode:'sandbox',publicOrigin:config.origin,zalopay:{appId:123,key1:'key1',key2:'key2'}};
 const o=(await createOrderService(f.db,payments).create(orderInput('zalopay'),customer)).order;
 const service=walletService(f.db,payments,{create:async()=>({payUrl:'https://qcgateway.zalopay.vn/pay',qrPayload:'qa'}),query:async()=>null});await service.start(o.id,customer);
 const a=(await f.db.query<{provider_order_id:string}>('SELECT provider_order_id FROM wallet_attempts WHERE order_id=@arg1',[o.id])).rows[0]!;
 await assert.rejects(service.settle('zalopay',{providerOrderId:a.provider_order_id,transactionId:'qa',amount:1}),{code:'PAYMENT_MISMATCH'});assert.equal(await count(`payment_receipt:${o.id.toLowerCase()}`),0);
 const result={providerOrderId:a.provider_order_id,transactionId:'qa',amount:o.total};await service.settle('zalopay',result);await service.settle('zalopay',result);
 assert.equal(await count(`payment_receipt:${o.id.toLowerCase()}`),1);const row=(await f.db.query<{payload:string}>('SELECT payload FROM email_outbox WHERE dedupe_key=@arg1',[`payment_receipt:${o.id.toLowerCase()}`])).rows[0]!;assert.ok(renderMail('payment_receipt',JSON.parse(row.payload),config).text.includes('SANDBOX'));
});
test('Zalo account can supply real order email; synthetic addresses are never sent mail',async()=>{
 const auth=createAuthService(f.db),social=await auth.socialLogin('zalo',{subject:randomUUID(),name:'Zalo QA'});
 const bad=orderInput();bad.customer.email=social.profile.email;await assert.rejects(createOrderService(f.db).create(bad,social.token),{code:'INVALID_ORDER'});
 const good=orderInput();good.customer.email='zalo-buyer@example.com';const o=(await createOrderService(f.db).create(good,social.token)).order;assert.equal(o.customer.email,good.customer.email);assert.equal(await count(`order_received:${o.id.toLowerCase()}`),1);
 await passwordResetService(f.db,config).request('customer',social.profile.email);assert.equal((await f.db.query('SELECT id FROM password_resets WHERE account_id=@arg1',[social.profile.id])).rows.length,0);
});
test('forgot password is generic, throttled; DB stores hash but no raw reset token',async()=>{
 const svc=passwordResetService(f.db,config);assert.equal(await svc.request('customer','absent@example.com'),undefined);await svc.request('customer',account.email);const reset=await latestReset();
 assert.equal(reset.token_hash,createHash('sha256').update(resetToken(reset.id,config.resetKey!)).digest('hex'));assert.notEqual(reset.token_hash,resetToken(reset.id,config.resetKey!));
 const row=(await f.db.query<{payload:string}>('SELECT payload FROM email_outbox WHERE dedupe_key=@arg1',[`password_reset:${reset.id.toLowerCase()}`])).rows[0]!;assert.ok(!row.payload.includes(resetToken(reset.id,config.resetKey!)));
 await svc.request('customer',account.email);assert.equal((await f.db.query('SELECT id FROM password_resets WHERE account_id=(SELECT id FROM customers WHERE email=@arg1)',[account.email])).rows.length,1);
 const mail=renderMail('password_reset',JSON.parse(row.payload),config);assert.ok(mail.text.includes('/reset-password#token='));assert.ok(!mail.text.includes('?token='));
});
test('reset enforces principal, expiry, password policy, single-use and revokes all sessions',async()=>{
 const reset=await latestReset(),svc=passwordResetService(f.db,config),auth=createAuthService(f.db);const second=(await auth.login('customer',account.email,account.password)).token;
 await assert.rejects(svc.reset('admin',tokenOf(reset.id),'New!1234'),{code:'INVALID_RESET_TOKEN'});await assert.rejects(svc.reset('customer',tokenOf(reset.id),'weak'),{code:'INVALID_PASSWORD'});
 await f.db.query('UPDATE password_resets SET expires_at=DATEADD(second,-1,SYSUTCDATETIME()) WHERE id=@arg1',[reset.id]);await assert.rejects(svc.reset('customer',tokenOf(reset.id),'New!1234'),{code:'INVALID_RESET_TOKEN'});await f.db.query('UPDATE password_resets SET expires_at=DATEADD(minute,30,SYSUTCDATETIME()) WHERE id=@arg1',[reset.id]);
 const results=await Promise.allSettled([svc.reset('customer',tokenOf(reset.id),'New!1234'),svc.reset('customer',tokenOf(reset.id),'New!1234')]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 for(const t of [customer,second])await assert.rejects(auth.me('customer',t));await assert.rejects(auth.login('customer',account.email,account.password));customer=(await auth.login('customer',account.email,'New!1234')).token;
});
test('changed password invalidates unconsumed reset; admin email reset revokes sessions',async()=>{
 const auth=createAuthService(f.db),email='rotate@example.com';await auth.register({...account,email});const session=await auth.login('customer',email,account.password);const svc=passwordResetService(f.db,config);await svc.request('customer',email);const reset=await latestReset(email);await auth.changePassword('customer',session.token,account.password,'Rotate!123');await assert.rejects(svc.reset('customer',tokenOf(reset.id),'Other!123'),{code:'INVALID_RESET_TOKEN'});
 await svc.request('admin','admin@example.com');const r=await latestReset('admin@example.com','admin');await svc.reset('admin',tokenOf(r.id),'AdminNew!123');await assert.rejects(auth.me('admin',admin));admin=(await auth.login('admin','admin@example.com','AdminNew!123')).token;
});
test('owner resets another admin and enqueues a notice without either password',async()=>{
 const service=adminManagement(f.db),created=await service.create(admin,{email:'editor@example.com',name:'Editor QA',role:'editor',active:true,password:'EditorOld!123'});
 const updated=await service.resetPassword(admin,created.id,{confirmed:true,password:'EditorNew!123',revision:created.revision});
 const row=(await f.db.query<{payload:string}>('SELECT payload FROM email_outbox WHERE dedupe_key=@arg1',[`admin-password-reset:${created.id}:${updated.revision}`])).rows[0]!;
 assert.ok(row);assert.ok(!row.payload.includes('EditorOld'));assert.ok(!row.payload.includes('EditorNew'));
 const auth=createAuthService(f.db);await assert.rejects(auth.login('admin','editor@example.com','EditorOld!123'));await auth.login('admin','editor@example.com','EditorNew!123');
});
test('HTTP forgot/reset enforces CSRF and generic results, unavailable SMTP is explicit',async()=>{
 const server=createApp(f.db,()=>{},{origin:config.origin,secure:false,mail:config}).listen(0,'127.0.0.1');await once(server,'listening');const address=server.address();assert.ok(address&&typeof address!=='string');const base=`http://127.0.0.1:${address.port}/api/v1/auth/forgot-password`;
 try{ const headers={origin:config.origin,'x-aura-request':'1','content-type':'application/json'};const a=await fetch(base,{method:'POST',headers,body:JSON.stringify({email:account.email})});const b=await fetch(base,{method:'POST',headers,body:JSON.stringify({email:'absent@example.com'})});assert.equal(a.status,202);assert.deepEqual(await a.json(),await b.json());assert.equal((await fetch(base,{method:'POST',headers:{...headers,origin:'https://evil.example'},body:'{}'})).status,403);await assert.rejects(passwordResetService(f.db,disabledMail).request('customer',account.email),{code:'MAIL_UNAVAILABLE'});
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
test('SMTP failure retries durably without affecting orders, then concurrent dispatchers deliver each row once',async()=>{
 await f.db.query("UPDATE email_outbox SET state='SKIPPED' WHERE state='PENDING'");const key='retry:'+randomUUID();await f.db.transaction(tx=>enqueueMail(tx,key,account.email,'welcome',{name:'Retry QA'}));
 await dispatchMail(f.db,config,async()=>{throw Error('Sensitive SMTP diagnostics');},()=>{});const retry=(await f.db.query<{state:string;attempts:number;last_error:string}>('SELECT state,attempts,last_error FROM email_outbox WHERE dedupe_key=@arg1',[key])).rows[0]!;assert.equal(retry.state,'PENDING');assert.equal(retry.attempts,1);assert.equal(retry.last_error,'DELIVERY_FAILED');
 await f.db.query('UPDATE email_outbox SET available_at=SYSUTCDATETIME() WHERE dedupe_key=@arg1',[key]);const sent:Parameters<MailSender>[0][]=[];const send:MailSender=async message=>{sent.push(message);await new Promise(r=>setTimeout(r,25));};await Promise.all([dispatchMail(f.db,config,send,()=>{}),dispatchMail(f.db,config,send,()=>{})]);assert.equal(sent.length,1);assert.equal(sent[0]!.to,account.email);assert.ok(sent[0]!.messageId.startsWith('<aura-'));assert.equal((await f.db.query<{payload:string}>('SELECT payload FROM email_outbox WHERE dedupe_key=@arg1',[key])).rows[0]!.payload,'{}');
});
test('expired reset mail is skipped; eight failed sends stop automatic retries',async()=>{
 const svc=passwordResetService(f.db,config),email='expired@example.com';await createAuthService(f.db).register({...account,email});await svc.request('customer',email);const r=await latestReset(email);await f.db.query('UPDATE password_resets SET expires_at=DATEADD(second,-1,SYSUTCDATETIME()) WHERE id=@arg1',[r.id]);const messages:Parameters<MailSender>[0][]=[];await dispatchMail(f.db,config,async m=>{messages.push(m);},()=>{});assert.ok(!messages.some(m=>m.subject==='Đặt lại mật khẩu Aura'));assert.equal((await f.db.query<{state:string}>('SELECT state FROM email_outbox WHERE dedupe_key=@arg1',[`password_reset:${r.id.toLowerCase()}`])).rows[0]!.state,'SKIPPED');
 const key='dead:'+randomUUID();await f.db.transaction(tx=>enqueueMail(tx,key,account.email,'welcome',{name:'Dead QA'}));await f.db.query('UPDATE email_outbox SET attempts=7 WHERE dedupe_key=@arg1',[key]);await dispatchMail(f.db,config,async()=>{throw Error('fail');},()=>{});assert.equal((await f.db.query<{state:string}>('SELECT state FROM email_outbox WHERE dedupe_key=@arg1',[key])).rows[0]!.state,'FAILED');
});
