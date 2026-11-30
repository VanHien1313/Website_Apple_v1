import { createHash, randomUUID } from 'node:crypto';
import type { Database } from '../db/database.ts';
import { lockTransaction } from '../db/database.ts';
import { ApiError, type Principal } from './service.ts';
import { hashPassword, validPassword } from './password.ts';
import { deliverableEmail, type MailConfig } from '../email/config.ts';
import { enqueueMail } from '../email/outbox.ts';
import { resetToken } from '../email/templates.ts';
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const table = (kind: Principal) => kind === 'admin' ? 'admin_users' : 'customers';
const badToken = () => new ApiError(422, 'INVALID_RESET_TOKEN', 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Hãy yêu cầu liên kết mới.');
export function passwordResetService(db: Database, config: MailConfig) {
 return {
  async request(kind: Principal, input: unknown) {
   if (!config.enabled) throw new ApiError(503, 'MAIL_UNAVAILABLE', 'Chức năng email chưa sẵn sàng. Vui lòng thử lại sau.');
   const started = Date.now();
   try {
    const email = typeof input === 'string' ? input.trim().toLowerCase() : '';
    if (!deliverableEmail(email)) return;
    await db.transaction(async tx => {
     await lockTransaction(tx, `password-reset:${kind}:${digest(email)}`);
     const account = (await tx.query<{ id: string; credential_version: number; password_hash: string }>(`SELECT id,credential_version,password_hash FROM ${table(kind)} WITH (UPDLOCK,HOLDLOCK) WHERE email=@arg1 ${kind === 'admin' ? 'AND active=1' : ''}`, [email])).rows[0];
     // OAuth-only identities must continue signing in with their original provider.
     if (!account || account.password_hash === '!social-only') return;
     const recent = (await tx.query<{ total: number; last: Date }>(`SELECT COUNT(*) AS total,MAX(created_at) AS last FROM password_resets WHERE principal=@arg1 AND account_id=@arg2 AND created_at>DATEADD(hour,-1,SYSUTCDATETIME())`, [kind,account.id])).rows[0]!;
     if (recent.total >= 5 || recent.last && Date.now() - new Date(recent.last).getTime() < 60000) return;
     const id = randomUUID(), token = resetToken(id,config.resetKey!);
     await tx.query('INSERT INTO password_resets(id,principal,account_id,credential_version,token_hash) VALUES (@arg1,@arg2,@arg3,@arg4,@arg5)', [id,kind,account.id,account.credential_version,digest(token)]);
     await enqueueMail(tx,`password_reset:${id}`,email,'password_reset',{ resetId:id, principal:kind });
    });
   } finally {
    // Same generic response and minimum delay for absent, OAuth-only and existing accounts.
    await new Promise(resolve => setTimeout(resolve,Math.max(0,350-Date.now()+started)));
   }
  },
  async reset(kind: Principal, input: unknown, newPassword: unknown) {
   if (!config.enabled) throw new ApiError(503, 'MAIL_UNAVAILABLE', 'Chức năng email chưa sẵn sàng. Vui lòng thử lại sau.');
   if (typeof input !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[a-f0-9]{64}$/i.test(input)) throw badToken();
   if (!validPassword(newPassword)) throw new ApiError(422, 'INVALID_PASSWORD', 'Mật khẩu mới phải dài 8–128 ký tự, có chữ in hoa và ký tự đặc biệt.');
   const [id, token] = input.split('.'), hash = await hashPassword(newPassword);
   await db.transaction(async tx => {
    await lockTransaction(tx, `password-reset-consume:${id!.toLowerCase()}`);
    const reset = (await tx.query<{ account_id: string; credential_version: number }>(`SELECT account_id,credential_version FROM password_resets WITH (UPDLOCK,HOLDLOCK) WHERE id=@arg1 AND token_hash=@arg2 AND principal=@arg3 AND consumed_at IS NULL AND expires_at>SYSUTCDATETIME()`, [id,digest(token!),kind])).rows[0];
    if (!reset) throw badToken();
    const account = (await tx.query<{ email: string }>(`UPDATE ${table(kind)} SET password_hash=@arg1,credential_version=credential_version+1 OUTPUT INSERTED.email WHERE id=@arg2 AND credential_version=@arg3 ${kind === 'admin' ? 'AND active=1' : ''}`, [hash,reset.account_id,reset.credential_version])).rows[0];
    if (!account) throw badToken();
    await tx.query('UPDATE password_resets SET consumed_at=SYSUTCDATETIME() WHERE principal=@arg1 AND account_id=@arg2 AND consumed_at IS NULL', [kind,reset.account_id]);
    await tx.query(`UPDATE sessions SET revoked_at=SYSUTCDATETIME() WHERE ${kind === 'admin' ? 'admin_id' : 'customer_id'}=@arg1 AND revoked_at IS NULL`, [reset.account_id]);
    await enqueueMail(tx,`password_changed:${kind}:${reset.account_id}:${reset.credential_version+1}`,account.email,'password_changed',{ principal:kind });
   });
  },
 };
}
