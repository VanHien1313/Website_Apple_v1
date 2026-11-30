import { readFileSync } from 'node:fs';
export interface MailConfig {
 enabled: boolean; origin: string;
 host?: string; port?: number; secure?: boolean; user?: string; password?: string; from?: string; resetKey?: string;
}
export const disabledMail: MailConfig = { enabled: false, origin: 'http://127.0.0.1:3000' };
export function deliverableEmail(value: unknown): value is string {
 return typeof value === 'string' && value.length <= 254 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$/.test(value) && !/\.(invalid|test|local|example)$/i.test(value);
}
export function readMailConfig(env: NodeJS.ProcessEnv, origin: string): MailConfig {
 if (env.MAIL_ENABLED === undefined || env.MAIL_ENABLED === 'false') return { enabled: false, origin };
 if (env.MAIL_ENABLED !== 'true') throw Error('Invalid MAIL_ENABLED');
 const secret = (name: string) => {
  if (env[name] && env[name + '_FILE']) throw Error('Conflicting mail secret');
  const value = env[name + '_FILE'] ? readFileSync(env[name + '_FILE']!, 'utf8').trim() : env[name];
  if (!value || value.length > 4096 || /[\r\n]/.test(value)) throw Error('Missing/invalid mail secret');
  return value;
 };
 const port = Number(env.SMTP_PORT ?? 465), secure = env.SMTP_SECURE !== 'false';
 if (env.SMTP_SECURE && !['true','false'].includes(env.SMTP_SECURE) || !Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid SMTP transport');
 if (!env.SMTP_HOST || !/^[a-z0-9.-]+$/i.test(env.SMTP_HOST) || !deliverableEmail(env.SMTP_USER) || !deliverableEmail(env.MAIL_FROM)) throw Error('Invalid mail sender');
 const resetKey = secret('MAIL_RESET_KEY');
 if (!/^[a-f0-9]{64}$/i.test(resetKey)) throw Error('MAIL_RESET_KEY must be 32 random bytes in hex');
 return { enabled: true, origin, host: env.SMTP_HOST, port, secure, user: env.SMTP_USER, password: secret('SMTP_PASSWORD'), from: env.MAIL_FROM, resetKey };
}
