import { createHmac } from 'node:crypto';
import type { MailConfig } from './config.ts';
import type { MailTemplate } from './outbox.ts';
export const resetToken = (id: string, key: string) => createHmac('sha256', Buffer.from(key, 'hex')).update(`aura-password-reset:${id.toLowerCase()}`).digest('hex');
const escape = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]!));
const money = (v: unknown) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(typeof v === 'bigint' ? v : Number(v ?? 0));
const date = (v: unknown) => v ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(String(v))) : '';
const method = (v: unknown) => v === 'cod' ? 'Tiền mặt khi nhận hàng (COD)' : v === 'zalopay' ? 'ZaloPay' : String(v);
export function renderMail(template: MailTemplate, p: Record<string, any>, config: MailConfig) {
 let title: string, text: string, body: string;
 const link = (path: string, label: string) => `<p><a href="${escape(config.origin + path)}" style="color:#2554e8">${escape(label)}</a></p>`;
 if (template === 'welcome') {
  title = 'Chào mừng bạn đến với Aura'; text = `Xin chào ${p.name}, tài khoản Aura của bạn đã được tạo. Bạn có thể đăng nhập để mua sắm và theo dõi đơn hàng.`;
  body = `<p>Xin chào ${escape(p.name)},</p><p>Tài khoản Aura của bạn đã được tạo thành công.</p>${link('/login','Đăng nhập Aura')}`;
 } else if (template === 'password_reset') {
  title = 'Đặt lại mật khẩu Aura';
  const path = `${p.principal === 'admin' ? '/admin' : ''}/reset-password#token=${p.resetId}.${resetToken(String(p.resetId), config.resetKey!)}`;
  text = `Bạn vừa yêu cầu đặt lại mật khẩu Aura. Liên kết dùng một lần, hết hạn sau 30 phút: ${config.origin + path}\nNếu bạn không yêu cầu, hãy bỏ qua thư này.`;
  body = `<p>Bạn vừa yêu cầu đặt lại mật khẩu Aura.</p><p>Liên kết chỉ dùng một lần và hết hạn sau 30 phút.</p>${link(path,'Đặt lại mật khẩu')}<p>Nếu bạn không yêu cầu, hãy bỏ qua thư này. Không chia sẻ liên kết với người khác.</p>`;
 } else if (template === 'password_changed') {
  title = 'Mật khẩu Aura đã được thay đổi'; text = 'Mật khẩu tài khoản Aura của bạn vừa được thay đổi. Các phiên đăng nhập cũ đã kết thúc. Nếu không phải bạn thực hiện, hãy liên hệ Aura.';
  body = `<p>${escape(text)}</p>${link(p.principal === 'admin' ? '/admin/login' : '/login','Đăng nhập lại')}`;
 } else {
  title = `${template === 'payment_receipt' ? 'Phiếu thanh toán' : template === 'order_confirmed' ? 'Đã xác nhận đơn hàng' : 'Đã nhận đơn hàng'} ${p.orderCode}`;
  const summary = template === 'payment_receipt' ? (p.sandbox ? 'THANH TOÁN SANDBOX — Giao dịch thử nghiệm, không phải thu tiền thật.' : 'Aura đã ghi nhận thanh toán của đơn hàng.') : template === 'order_confirmed' ? 'Aura đã xác nhận đơn và đang chuẩn bị hàng.' : 'Aura đã nhận yêu cầu đặt hàng. Bạn có thể theo dõi tiến trình trên website.';
  const subtotalBeforeDiscount = BigInt(p.subtotal ?? 0) + BigInt(p.discount ?? 0);
  const lines = (p.items as Record<string, unknown>[]).map(i => `${i.name} · ${i.color ?? ''} · ${i.storage ?? ''} · SL ${i.quantity} · ${money(i.price)} · ${money(i.total)}`);
  text = `${title}\n${summary}\nKhách hàng: ${p.customer.fullName}\n${lines.join('\n')}\nTạm tính: ${money(subtotalBeforeDiscount)}\nGiảm giá: ${money(p.discount)}\nPhí giao hàng: ${money(p.shippingFee)}\nTổng cộng: ${money(p.total)}\nPhương thức: ${method(p.paymentMethod)}\n${config.origin}/account/orders/${p.id}`;
  body = `<p>Xin chào ${escape(p.customer.fullName)},</p><p><strong>${escape(summary)}</strong></p>${p.status === 'CANCELLED' ? '<p>Đơn đã hủy. Khoản thanh toán đến muộn cần đối soát; vui lòng liên hệ Aura.</p>' : ''}<p>Mã đơn: <strong>${escape(p.orderCode)}</strong><br>Ngày đặt: ${escape(date(p.createdAt))}<br>Người nhận: ${escape(p.customer.fullName)} · ${escape(p.customer.phone)}<br>Địa chỉ: ${escape([p.address.address,p.address.ward,p.address.province].filter(Boolean).join(', '))}</p>
  <table style="width:100%;border-collapse:collapse" cellpadding="8"><thead><tr style="background:#eef2ff"><th align="left">Sản phẩm</th><th>SL</th><th align="right">Đơn giá</th><th align="right">Thành tiền</th></tr></thead><tbody>${(p.items as Record<string, unknown>[]).map(i => `<tr><td style="border-bottom:1px solid #ddd">${escape(i.name)}<br><small>${escape([i.color,i.storage].filter(Boolean).join(' · '))}</small></td><td align="center">${escape(i.quantity)}</td><td align="right">${escape(money(i.price))}</td><td align="right">${escape(money(i.total))}</td></tr>`).join('')}</tbody></table>
  <p>Tạm tính: ${escape(money(subtotalBeforeDiscount))}<br>Giảm giá: ${escape(money(p.discount))}<br>Phí giao hàng: ${escape(money(p.shippingFee))}<br><strong>Tổng cộng: ${escape(money(p.total))}</strong></p><p>Phương thức: ${escape(method(p.paymentMethod))}${template === 'payment_receipt' ? `<br>Thanh toán: ${escape(date(p.payment?.paidAt))}${p.payment?.reference ? `<br>Mã giao dịch: ${escape(p.payment.reference)}` : ''}` : ''}</p>${link(`/account/orders/${p.id}`,'Xem đơn hàng (cần đăng nhập)')}${template === 'payment_receipt' ? '<p><small>Phiếu thanh toán của Aura, không phải hóa đơn GTGT.</small></p>' : ''}`;
 }
 const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escape(title)}</title></head><body style="margin:0;background:#f4f6fb;font-family:Arial,sans-serif;color:#17243e"><main style="max-width:700px;margin:24px auto;background:white;padding:28px;border-radius:16px"><div style="font-size:30px;font-weight:bold;color:#2554e8">Aura.</div><h1 style="font-size:22px">${escape(title)}</h1>${body}<hr><p style="font-size:12px;color:#637089">Email tự động từ Aura Store.</p></main></body></html>`;
 return { subject: title, text, html, attachments: template === 'payment_receipt' ? [{ filename: `Bill-${String(p.orderCode).replace(/[^A-Z0-9-]/gi,'')}.html`, content: html, contentType: 'text/html; charset=utf-8' }] : [] };
}
