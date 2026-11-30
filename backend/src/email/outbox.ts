import { randomUUID } from 'node:crypto';
import type { SqlClient } from '../db/database.ts';
import { deliverableEmail } from './config.ts';
export type MailTemplate = 'welcome' | 'password_reset' | 'password_changed' | 'order_received' | 'order_confirmed' | 'payment_receipt';
export async function enqueueMail(tx: SqlClient, key: string, recipient: string, template: MailTemplate, payload: Record<string, unknown>) {
 if (!deliverableEmail(recipient)) return;
 await tx.query(`IF NOT EXISTS (SELECT id FROM email_outbox WITH (UPDLOCK,HOLDLOCK) WHERE dedupe_key=@arg1)
 INSERT INTO email_outbox(id,dedupe_key,recipient,template,payload) VALUES (@arg2,@arg1,@arg3,@arg4,@arg5)`,
 [key, randomUUID(), recipient, template, JSON.stringify(payload)]);
}
/** Snapshot the committed order, not mutable catalog prices. Called inside the order/payment transaction. */
export async function enqueueOrderMail(tx: SqlClient, id: string, template: 'order_received' | 'order_confirmed' | 'payment_receipt') {
 const order = (await tx.query(`SELECT id,order_code AS orderCode,customer_snapshot AS customer,shipping_address AS address,
 subtotal,discount,shipping_fee AS shippingFee,total,payment_method AS paymentMethod,payment_status AS paymentStatus,status,
 CONVERT(varchar(30),created_at,126)+'Z' AS createdAt FROM orders WHERE id=@arg1`, [id])).rows[0];
 if (!order || template === 'payment_receipt' && order.paymentStatus !== 'PAID') return;
 const customer = JSON.parse(String(order.customer)) as { email: string; fullName: string; phone: string };
 if (!deliverableEmail(customer.email)) return;
 const items = (await tx.query('SELECT product_name AS name,color_name AS color,storage,quantity,unit_price AS price,total_price AS total FROM order_items WHERE order_id=@arg1 ORDER BY id', [id])).rows;
 const payment = (await tx.query(`SELECT TOP (1) provider_ref AS reference,CONVERT(varchar(30),paid_at,126)+'Z' AS paidAt FROM payments WHERE order_id=@arg1 ORDER BY paid_at DESC`, [id])).rows[0];
 const attempt = (await tx.query('SELECT environment FROM wallet_attempts WHERE order_id=@arg1', [id])).rows[0];
 await enqueueMail(tx, `${template}:${id.toLowerCase()}`, customer.email, template, { ...order, customer, address: JSON.parse(String(order.address)), items, payment, sandbox: order.paymentMethod !== 'cod' && attempt?.environment === 'sandbox' });
}
