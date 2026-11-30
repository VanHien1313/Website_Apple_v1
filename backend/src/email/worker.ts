import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import type { Database } from '../db/database.ts';
import { lockTransaction } from '../db/database.ts';
import type { MailConfig } from './config.ts';
import type { MailTemplate } from './outbox.ts';
import { renderMail } from './templates.ts';
type Mail = ReturnType<typeof renderMail> & { from: { name: string; address: string }; to: string; messageId: string };
export type MailSender = (message: Mail) => Promise<void>;
export function smtpSender(config: MailConfig): MailSender {
 const transport = nodemailer.createTransport({ host: config.host, port: config.port, secure: config.secure,
  requireTLS: true, auth: { user: config.user, pass: config.password }, tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
  connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
  disableFileAccess: true, disableUrlAccess: true, logger: false, debug: false });
 return async message => { const info = await transport.sendMail(message); if (!info.accepted?.length || info.rejected?.length) throw Error('SMTP_RECIPIENT_REJECTED'); };
}
export async function dispatchMail(db: Database, config: MailConfig, send?: MailSender, log = (entry: Record<string, unknown>) => console.log(JSON.stringify(entry)), shouldStop = () => false) {
 if (!config.enabled) return 0;
 const sender = send ?? smtpSender(config);
 let count = 0;
 for (let i = 0; i < 10 && !shouldStop(); i++) {
  const lease = randomUUID();
  const row = await db.transaction(async tx => {
   await lockTransaction(tx, 'aura:email-dispatch');
   return (await tx.query<{ id: string; recipient: string; template: MailTemplate; payload: string; attempts: number }>(`UPDATE email_outbox SET state='SENDING',attempts=attempts+1,lease_id=@arg1,available_at=DATEADD(minute,10,SYSUTCDATETIME())
    OUTPUT INSERTED.id,INSERTED.recipient,INSERTED.template,INSERTED.payload,INSERTED.attempts WHERE id=(SELECT TOP (1) id FROM email_outbox WITH (UPDLOCK,HOLDLOCK)
    WHERE state IN ('PENDING','SENDING') AND available_at<=SYSUTCDATETIME() ORDER BY created_at,id)`, [lease])).rows[0];
  });
  if (!row) break;
  try {
   const payload = JSON.parse(row.payload);
   if (row.template === 'password_reset') {
    const reset = (await db.query(`SELECT r.id FROM password_resets r JOIN ${payload.principal === 'admin' ? 'admin_users' : 'customers'} a ON a.id=r.account_id
     WHERE r.id=@arg1 AND r.consumed_at IS NULL AND r.expires_at>SYSUTCDATETIME() AND r.credential_version=a.credential_version`, [payload.resetId])).rows[0];
    if (!reset) { await db.query("UPDATE email_outbox SET state='SKIPPED',payload='{}',lease_id=NULL WHERE id=@arg1 AND lease_id=@arg2", [row.id,lease]); continue; }
   }
   const message = renderMail(row.template, payload, config);
   await sender({ ...message, to: row.recipient, from: { name: 'Aura Store', address: config.from! }, messageId: `<aura-${row.id.toLowerCase()}@${config.from!.split('@')[1]}>` });
   await db.query("UPDATE email_outbox SET state='SENT',sent_at=SYSUTCDATETIME(),lease_id=NULL,last_error=NULL,payload='{}' WHERE id=@arg1 AND lease_id=@arg2", [row.id,lease]);
   log({ event: 'email_sent', id: row.id, template: row.template }); count++;
  } catch {
   // Never persist SMTP diagnostics: they may contain recipient addresses or credentials.
   await db.query(`UPDATE email_outbox SET state=@arg1,lease_id=NULL,last_error='DELIVERY_FAILED',available_at=DATEADD(second,@arg2,SYSUTCDATETIME()) WHERE id=@arg3 AND lease_id=@arg4`,
    [row.attempts >= 8 ? 'FAILED' : 'PENDING', Math.min(3600, 30 * 2 ** Math.min(row.attempts,7)), row.id,lease]);
   log({ event: 'email_delivery_failed', id: row.id, template: row.template, attempt: row.attempts });
  }
 }
 // Reset hashes become useless after expiry; keep no old reset or bill payload indefinitely.
 await db.query("DELETE FROM password_resets WHERE expires_at<DATEADD(day,-7,SYSUTCDATETIME())");
 await db.query("UPDATE email_outbox SET payload='{}' WHERE created_at<DATEADD(day,-7,SYSUTCDATETIME()) AND state IN ('FAILED','SKIPPED')");
 return count;
}
export function startMailWorker(db: Database, config: MailConfig) {
 let running: Promise<unknown> | undefined, stopping = false;
 const tick = () => { if (!config.enabled || running || stopping) return; running = dispatchMail(db,config,undefined,undefined,() => stopping).catch(() => console.error(JSON.stringify({ event: 'email_worker_failed' }))).finally(() => { running = undefined; }); };
 const timer = setInterval(tick,10000); timer.unref(); tick();
 return async () => { stopping = true; clearInterval(timer); await running; };
}
