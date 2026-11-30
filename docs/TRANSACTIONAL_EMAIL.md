# Email giao dịch Aura

Đã bật trên hosting Aura ngày 01/12/2026. SMTP từ Azure đã gửi được thư thật tới hộp thư kiểm thử do người vận hành chỉ định.

## Luồng đã tích hợp

| Sự kiện | Email |
|---|---|
| Đăng ký tài khoản mật khẩu / tạo tài khoản Google lần đầu | Chào mừng, không gửi mật khẩu |
| Yêu cầu quên mật khẩu | Link đặt lại mật khẩu một lần, hiệu lực 30 phút |
| Đổi/đặt lại mật khẩu, owner đặt lại mật khẩu admin khác | Thông báo mật khẩu thay đổi; thu hồi phiên cũ |
| Tạo đơn mới | Đã nhận yêu cầu đặt hàng, bảng chi tiết và tổng tiền |
| Admin chuyển đơn sang PROCESSING | Xác nhận đơn, chuẩn bị hàng |
| Backend xác minh ví đã thanh toán hoặc admin ghi nhận thu COD | Phiếu thanh toán HTML trong thư và file `.html` đính kèm |

Đây là email chào mừng đăng ký, chưa phải luồng bắt buộc xác minh email trước đăng nhập. Phiếu thanh toán không phải hóa đơn GTGT. Sandbox ghi rõ là giao dịch thử nghiệm. Không gửi bill khi chỉ mở trang chuyển hướng thanh toán, callback sai chữ ký/sai tiền hoặc đơn chưa thanh toán. Thanh toán đến muộn cho đơn đã hủy có thông báo cần đối soát, không được hiểu là xác nhận giao hàng.

Google/Zalo-only không được tạo mật khẩu qua quên mật khẩu. Email Zalo nội bộ `@zalo.aura.invalid` không nhận thư; người mua nhập địa chỉ thật khi checkout, email lưu trong snapshot đơn, không tự liên kết hoặc sửa danh tính tài khoản. Email `owner@aura.local` cũng không nhận thư.

## Gmail cho đồ án

1. Tạo Gmail riêng cho website, bật xác minh hai bước.
2. Truy cập https://myaccount.google.com/apppasswords và tạo mật khẩu ứng dụng `Aura Hosting`.
3. Lưu mật khẩu ứng dụng trong tệp secret trên server; không dùng mật khẩu Gmail chính và không commit vào Git.
4. Dùng Gmail đó cho cả SMTP_USER và MAIL_FROM. SMTP Gmail: smtp.gmail.com, cổng 465/TLS (hoặc 587/STARTTLS).

Gmail có hạn mức và có thể chặn kết nối bất thường; theo dõi lỗi gửi và dùng dịch vụ email giao dịch khi vận hành thương mại. Tham khảo: [Google App Password](https://support.google.com/mail/answer/185833), [Gmail SMTP](https://developers.google.com/workspace/gmail/imap/imap-smtp), [Nodemailer SMTP](https://nodemailer.com/smtp).

## Cấu hình backend

```dotenv
MAIL_ENABLED=true
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-aura-account@gmail.com
MAIL_FROM=your-aura-account@gmail.com
SMTP_PASSWORD_FILE=/run/secrets/smtp_password
MAIL_RESET_KEY_FILE=/run/secrets/mail_reset_key
```

`MAIL_RESET_KEY` là 32 byte ngẫu nhiên mã hóa hex (64 ký tự), tạo một lần và giữ nguyên qua các lần deploy. Có thể dùng SMTP_PASSWORD / MAIL_RESET_KEY trực tiếp từ environment secret, nhưng không đặt đồng thời biến thường và biến `_FILE`. Không đưa các biến trên vào frontend/VITE_* hoặc thư mục publish Netlify.

Ví dụ tạo khóa bằng Node.js (chuyển thẳng stdout vào tệp secret, không in trên chat/console):

```sh
node --input-type=module -e "import {randomBytes} from 'node:crypto'; process.stdout.write(randomBytes(32).toString('hex'))" > /duong-dan-secret/mail-reset-key.txt
chmod 600 /duong-dan-secret/mail-reset-key.txt
```

Thêm migration `013_transactional_email.sql` bằng tài khoản có quyền DDL trước khi chạy image mới. Tài khoản app tiếp tục chỉ có quyền nghiệp vụ; không chạy seed/restore vào AuraStoreTeam khi cập nhật. Backup COPY_ONLY có checksum trước migration; triển khai backend Azure trước frontend Netlify để các API mới sẵn sàng.

## Bảo vệ đặt lại mật khẩu

- API trả cùng thông báo cho tài khoản không tồn tại, tài khoản xã hội và tài khoản mật khẩu.
- CSRF Origin/header như các API tài khoản; giới hạn IP 20 yêu cầu/phút, mỗi tài khoản tối đa 5 yêu cầu/giờ, cách nhau tối thiểu 60 giây.
- Reset URL chứa token trong fragment (`#token=`), không đi vào HTTP access log/referrer. Trang xóa fragment sau khi mở và không đặt token vào local/session storage.
- Database chỉ lưu SHA-256 token. Outbox chỉ lưu reset ID/principal; worker tạo token bằng HMAC với khóa riêng ngoài database. Không lưu link/token/mật khẩu thô trong outbox hay log.
- Token gắn customer/admin, credential_version, hạn dùng, dùng một lần; đổi mật khẩu khác làm link cũ mất hiệu lực. Mọi session cũ bị thu hồi khi reset.
- Không thay đổi email/tài khoản hay đăng nhập tự động sau reset. Email thông báo không chứa mật khẩu mới.

## Hàng đợi và vận hành

`email_outbox` được ghi cùng transaction tài khoản/đơn/thanh toán. Worker poll mỗi 10 giây, xử lý tối đa 10 thư/lượt, có lease 10 phút và message ID ổn định. Retry tăng dần tối đa 8 lần; sau đó `FAILED`. `password_reset` hết hạn/đã dùng/mật khẩu đổi sẽ `SKIPPED`. Xóa payload sau gửi thành công; payload lỗi được làm trống sau 7 ngày, reset record quá hạn 7 ngày được dọn. Mặc định MAIL_ENABLED=false: worker không gửi; email sự kiện mới vẫn chờ trong outbox để có thể gửi khi bật cấu hình, không backfill đơn/tài khoản cũ.

Chỉ ghi ID/template/trạng thái, không ghi secret, địa chỉ, token hoặc SMTP diagnostics. Admin đọc trạng thái bằng SQL (không hiển thị payload chứa dữ liệu cá nhân):

```sql
SELECT state, template, COUNT(*) AS total FROM email_outbox GROUP BY state, template;
SELECT TOP (20) id, template, state, attempts, created_at, sent_at, last_error
FROM email_outbox ORDER BY created_at DESC;
```

Sau sửa cấu hình có thể retry một email FAILED cụ thể, đã kiểm tra đúng người nhận/sự kiện:

```sql
UPDATE email_outbox SET state='PENDING', attempts=0, available_at=SYSUTCDATETIME(), last_error=NULL
WHERE id='ID_DA_KIEM_TRA' AND state='FAILED' AND payload<>'{}';
```

Dedupe key đảm bảo không tạo thêm bản ghi khi checkout/callback lặp. SMTP là cơ chế giao ít nhất một lần: nếu SMTP đã nhận nhưng worker chết trước khi cập nhật SENT, retry có thể tạo thư trùng; không cam kết gửi đúng một lần tuyệt đối. SENT nghĩa là SMTP chấp nhận, không chứng minh đã vào Inbox; kiểm tra Inbox/Spam khi nghiệm thu. Không tự gửi lại tất cả đơn cũ.

## Kiểm thử

`backend/tests/email.test.ts` chạy trên database AuraTest ngẫu nhiên và sender giả, kiểm tra atomic enqueue/rollback, callback trùng/sai tiền, bill COD/sandbox, Zalo email, reset expiry/replay/principal/session, CSRF, SMTP retry/concurrent lease và giới hạn lỗi. Bộ test không gửi thư ra ngoài. Kiểm thử SMTP thực tế và hộp thư nhận phải làm riêng bằng cấu hình secret và địa chỉ do người vận hành cung cấp.
