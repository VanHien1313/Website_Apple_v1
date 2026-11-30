# Aura — website thương mại điện tử

Dự án đồ án môn học gồm cửa hàng Apple, tài khoản khách hàng, đặt hàng, thanh toán thử nghiệm và quản trị. Công nghệ: React 19, TypeScript, Vite, Tailwind CSS, Express, SQL Server 2022 và Docker.

**Cập nhật: 01/12/2026.** Nhánh đang phát triển: `feat/google-zalo-login-wallet-qr`.

## Trạng thái hiện tại

| Thành phần | Cấu hình hiện tại |
| --- | --- |
| Website | [https://aura-store-vn.netlify.app](https://aura-store-vn.netlify.app) |
| Frontend | Build chế độ API, triển khai lên Netlify |
| Backend | Express/Docker trên Azure VM `aura-web-01`; Netlify proxy API qua HTTPS |
| Database chính | `AuraStoreTeam` trong SQL Server Docker trên Azure, giữ dữ liệu sau chuyển hosting |
| Đăng nhập khách hàng | Email/mật khẩu, Google và Zalo; OAuth cần cấu hình khóa backend |
| Thanh toán trên giao diện | COD và ZaloPay / QR sandbox; đã bỏ lựa chọn MoMo |
| Email giao dịch | Đã bật Gmail SMTP qua TLS trên Azure; khóa gửi thư chỉ lưu ở backend |

**Website đã chạy độc lập với Mac/ngrok.** Frontend ở Netlify; backend, SQL Server và HTTPS proxy ở Azure. Đã kiểm tra qua link công khai khi backend Mac tắt. Các thao tác quản trị/đặt hàng trên website hiện ghi vào database Azure; bản local cũ không tự đồng bộ.

Azure dùng tín dụng **Azure for Students**, spending limit đang bật. VM 2 CPU / 4 GB tiêu thụ khoảng 31 USD tín dụng/tháng cho compute tại thời điểm triển khai, cộng ổ đĩa/IP. Đây không phải hosting miễn phí vô thời hạn; cần theo dõi tín dụng và sao lưu database đang chạy trước khi hết hạn/hết credit. [Vận hành Azure và kết quả chuyển hosting](docs/AZURE_HOSTING.md).

Repository không chứa database `AuraStoreTeam`, tài khoản/mật khẩu đã tạo trên máy, khóa Google/Zalo/ZaloPay hay các file cấu hình riêng. Clone mã nguồn không tự khôi phục những dữ liệu và quyền truy cập này.

## Chức năng

### Cửa hàng và khách hàng

- Danh mục iPhone, iPad, Mac, Apple Watch và AirPods; tìm kiếm, lọc giá/cấu hình, sắp xếp và phân trang bằng API SQL Server.
- Chi tiết sản phẩm, ảnh, màu, cấu hình, SKU, giá và tồn kho. Catalog đi kèm mã nguồn hiện có **48 sản phẩm / 133 SKU**; dữ liệu đang vận hành có thể thay đổi qua quản trị.
- Trang chủ đưa AirPods xuống sau bộ sưu tập và giới thiệu các mẫu mới được chọn trong catalog. Các đời cũ vẫn bán trong danh mục AirPods.
- Giỏ hàng, chọn sản phẩm mua, báo giá phía backend và kiểm tra lại giá/tồn trước khi tạo đơn.
- Đăng ký, đăng nhập bằng mật khẩu, đăng nhập Google/Zalo, đăng xuất, hồ sơ, địa chỉ, đổi mật khẩu và lịch sử đơn theo tài khoản.
- Checkout yêu cầu đăng nhập, tính phí giao hàng, giữ hàng và chống tạo đơn trùng khi gửi lại cùng yêu cầu.
- Theo dõi đơn, xem lịch sử và hủy đơn theo trạng thái được phép.

### Thanh toán

- **COD:** tạo đơn chưa thanh toán; quản trị xử lý giao hàng và xác nhận thu tiền theo quy trình.
- **ZaloPay sandbox:** tạo phiên thanh toán, mở cổng để xem QR/mở ví thử nghiệm, nhận callback có xác minh chữ ký và truy vấn đối soát tự động. Kết quả thanh toán không lấy từ tham số chuyển hướng của trình duyệt.
- Worker đối soát chạy mỗi 30 giây; trang phiên thanh toán tự đọc trạng thái mỗi 10 giây. Thời gian thực tế phụ thuộc phản hồi của cổng.
- Đã bỏ MoMo khỏi lựa chọn checkout. Mã tích hợp MoMo cũ vẫn còn trong backend để tương thích; không xóa lịch sử đơn.
- Chỉ hỗ trợ `PAYMENT_MODE=off` hoặc `sandbox`, chưa triển khai thanh toán production. Sandbox dùng ứng dụng/số dư thử nghiệm; giao dịch có thể bị hạn mức tài khoản thử chặn. Kiểm thử tự động dùng gateway giả, không thay thế nghiệm thu merchant của nhà cung cấp.

### Email giao dịch

- Thư chào mừng khi đăng ký bằng email/mật khẩu hoặc lần đầu đăng nhập Google có email thật. Đây là thông báo tạo tài khoản, chưa phải bước bắt buộc xác minh email trước đăng nhập.
- Quên mật khẩu tại `/forgot-password` (quản trị: `/admin/forgot-password`): liên kết dùng một lần, hết hạn sau 30 phút; đặt lại mật khẩu thu hồi mọi phiên cũ. Tài khoản Google/Zalo tiếp tục dùng nhà cung cấp ban đầu.
- Thông báo khi đổi/đặt lại mật khẩu, kể cả khi owner đặt lại mật khẩu của quản trị viên khác; thư không chứa mật khẩu.
- Email khi nhận đơn và khi quản trị xác nhận xử lý đơn; phiếu thanh toán có bảng sản phẩm, tổng tiền và bản HTML đính kèm sau khi backend ghi nhận thanh toán.
- Bill ZaloPay sandbox ghi rõ giao dịch thử nghiệm; COD chỉ gửi bill sau khi quản trị ghi nhận đã thu tiền.
- Email được lưu trong hàng đợi SQL cùng giao dịch nghiệp vụ, gửi lại có giới hạn khi SMTP lỗi. Callback/yêu cầu đặt đơn lặp không tạo thêm email cùng sự kiện.
- Bản hosting hiện đã bật gửi thư. Bản clone mặc định `MAIL_ENABLED=false`, cần cấu hình SMTP riêng trước khi sử dụng email. Email nội bộ Zalo/`owner@aura.local` không nhận thư; khách Zalo nhập email thật khi checkout.
- Bill có khoản giảm giá hiển thị tiền hàng trước giảm, số tiền giảm, phí giao hàng và tổng thanh toán. Đây là phiếu thanh toán của đồ án, không phải hóa đơn GTGT.

Xem [cấu hình, kiểm thử và vận hành email](docs/TRANSACTIONAL_EMAIL.md).

### Quản trị

- Đăng nhập riêng tại `/admin/login`; phân quyền owner/editor, khóa tài khoản và thu hồi phiên.
- Quản lý danh mục, sản phẩm, cấu hình, màu, SKU, giá/tồn và upload ảnh lưu SQL Server.
- Quản lý đơn, chuyển trạng thái, ghi nhận COD, lịch sử thao tác và xử lý xung đột phiên bản dữ liệu.
- Tra cứu khách hàng, quản lý tài khoản quản trị, owner đặt lại mật khẩu quản trị khác.
- Báo cáo doanh thu theo ngày/tuần/tháng; chỉ tính đơn hoàn thành đã thanh toán theo quy tắc hệ thống, loại giao dịch sandbox khỏi doanh thu thực.

## Lấy mã nguồn

Cần Git và **Node.js 24.x** cho các lệnh npm. Chạy toàn ứng dụng bằng Docker cần Docker Desktop/Engine đang hoạt động, hỗ trợ Linux containers và Docker Compose. SQL Server container dùng `linux/amd64`; máy Apple Silicon cần Docker hỗ trợ chạy image này.

```sh
git clone --branch feat/google-zalo-login-wallet-qr https://github.com/VanHien1313/Website_Apple_v1.git
cd Website_Apple_v1
```

Nếu đã clone và đã lưu/commit các thay đổi riêng:

```sh
git switch feat/google-zalo-login-wallet-qr
git pull --ff-only
```

Các lệnh tiếp theo chạy từ thư mục gốc repository, trừ khi có ghi khác.

## Dùng bản hosting hiện tại

Mở [website Aura](https://aura-store-vn.netlify.app) hoặc [quản trị](https://aura-store-vn.netlify.app/admin/login) từ trình duyệt trên máy khác. Không cần clone project, cài Docker hay bật ngrok trên máy người xem. Tài khoản/mật khẩu quản trị được bàn giao riêng; không tự tạo tài khoản mặc định khi clone.

- Backend HTTPS: `https://aura-store-vn-api-8c89.indonesiacentral.cloudapp.azure.com`.
- Healthcheck qua Netlify: [health/ready](https://aura-store-vn.netlify.app/health/ready).
- Database chính là `AuraStoreTeam` trên Azure. Bản sao cũ trên Mac được giữ lại và backend Mac đang dừng; khởi động bản local không cập nhật dữ liệu trên hosting.
- Callback Google/Zalo/ZaloPay vẫn dùng domain Netlify ở bảng bên dưới. Việc chuyển máy chạy backend không đổi các callback này.
- Docker Compose, secret và backup trên máy chủ nằm ngoài Git. Xem [bàn giao Azure](docs/AZURE_HOSTING.md) để biết cách kiểm tra và cập nhật.

`compose.team.yaml` trong repo chỉ chọn `AuraStoreTeam` **local đã có sẵn**; không tạo/restore database và không phải cấu hình Azure. Để test trên máy mới, dùng database riêng theo phần tiếp theo. Không restore dữ liệu mẫu hoặc chạy initializer `AuraStoreDocker` vào database Azure.

## Cài mới trên máy khác với database riêng

Quy trình này tạo **AuraStoreDocker**, độc lập với database chính `AuraStoreTeam`. Không cần khóa OAuth/thanh toán để chạy catalog, tài khoản mật khẩu, quản trị và COD. Google/Zalo sẽ bị khóa khi chưa cấu hình; ZaloPay checkout chưa được kích hoạt.

### 1. Tạo secret SQL trên máy mới

Windows PowerShell:

```powershell
./deploy/New-LocalSecrets.ps1
```

macOS/Linux, hoặc máy có Node.js 24:

```sh
node -e "const fs = require('node:fs'), crypto = require('node:crypto'); fs.mkdirSync('deploy/secrets', {recursive:true}); for (const name of ['sql-sa-password.txt','sql-app-password.txt']) { const file = 'deploy/secrets/' + name; if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('base64') + 'Aa1!', {flag:'wx', mode:0o600}); }"
```

Các lệnh chỉ tạo file còn thiếu, không in mật khẩu và không ghi đè secret đã có. Hai file nằm trong `deploy/secrets/` đã được Git ignore.

### 2. Build và khởi động

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps -a
docker compose logs --tail=80 init app
```

Đợi SQL Server sẵn sàng, `init` kết thúc với mã `0` và `app` healthy. Lần đầu có thể mất vài phút. Initializer tạo database/login ứng dụng và áp dụng migration; không tự tạo owner hoặc nhập sản phẩm.

### 3. Tạo owner cho database mới

Windows PowerShell:

```powershell
./deploy/New-DockerOwner.ps1 -Email owner@aura.local
```

macOS/Linux có Python 3, nhập mật khẩu qua prompt ẩn:

```sh
python3 -c 'import getpass,json; print(json.dumps({"email":"owner@aura.local","name":"Owner","password":getpass.getpass("Owner password: ")}))' | docker compose run --rm --no-deps -T app node backend/dist/auth/bootstrap-cli.js
```

Bootstrap yêu cầu mật khẩu 8–128 ký tự, có chữ in hoa và ký tự đặc biệt. Chỉ thực hiện được khi chưa có quản trị viên; không đặt lại tài khoản sẵn có. Mật khẩu của môi trường đang vận hành không lưu trong README và không tự cấp cho bản clone.

### 4. Nhập catalog có sẵn

Chạy preview để kiểm tra target và số lượng; `--apply` mới ghi dữ liệu vào database riêng:

```sh
node deploy/catalog-local.mjs
node deploy/catalog-local.mjs --apply
```

Không cần chạy lại công cụ chuẩn bị/tải ảnh: catalog JSON và ảnh đã được commit. Importer giữ giá/tồn của SKU đã có và không xóa khách hàng/đơn hàng. Xem [catalog](docs/CATALOG_IMPORT.md) và [AirPods](docs/AIRPODS_CATALOG.md) trước khi nhập vào database đã sử dụng.

### 5. Mở website và dừng ứng dụng

- Cửa hàng: [http://127.0.0.1:4000](http://127.0.0.1:4000).
- Quản trị: [http://127.0.0.1:4000/admin/login](http://127.0.0.1:4000/admin/login), bằng owner vừa tạo.
- API/database: [http://127.0.0.1:4000/health/ready](http://127.0.0.1:4000/health/ready).

```sh
docker compose stop app
docker compose up -d app
```

`docker compose down` dừng stack và giữ volume. Không thêm `-v` nếu muốn giữ dữ liệu. Compose này phục vụ phát triển/đồ án local, chưa phải cấu hình hosting production.

## Sửa frontend bằng VS Code / Vite

Backend cổng `4000` và database cần chạy trước:

```sh
npm --prefix frontend ci
npm run dev
```

Vite chạy tại [http://127.0.0.1:3000](http://127.0.0.1:3000), proxy `/api` về `http://127.0.0.1:4000`. **`npm run dev` hiện dùng API thật**, tương đương `npm run dev:api`.

Đọc danh mục ở cổng 3000 vẫn dùng backend hiện có. Để đăng nhập, đổi dữ liệu hoặc đặt hàng qua Vite, backend phải có `APP_ORIGIN=http://127.0.0.1:3000`. Ví dụ cho stack cài mới `AuraStoreDocker`: tạo file riêng `deploy/secrets/compose.vite.yaml`:

```yaml
services:
  app:
    environment:
      APP_ORIGIN: http://127.0.0.1:3000
```

```sh
docker compose -f compose.yaml -f deploy/secrets/compose.vite.yaml up -d --no-deps app
```

Không áp dụng ví dụ này vào bản Netlify đang vận hành: đổi `APP_ORIGIN` sẽ ảnh hưởng đăng nhập/callback của bản đó. Sau khi test Vite trên stack riêng, dùng `docker compose up -d --no-deps app` để trở lại origin cổng 4000.

Nếu chỉ muốn xem frontend với dữ liệu mô phỏng trong trình duyệt, dùng `npm run dev:demo`. Chế độ này không dùng tài khoản SQL Server, không đăng nhập OAuth và không thanh toán thật.

## Cấu hình Google, Zalo và ZaloPay sandbox

Khóa chỉ cấp cho **backend**, không nhúng vào mã React hoặc biến `VITE_*`. Với Docker, dùng `env_file` trong override riêng dưới `deploy/secrets/`; với backend Node chạy trực tiếp, dùng `backend/.env` theo [file mẫu](backend/.env.example). Không ghi đè `.env` đã có.

| Tính năng | Biến backend |
| --- | --- |
| Origin đăng nhập/API | `APP_ORIGIN` |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` hoặc `GOOGLE_CLIENT_SECRET_FILE` |
| Zalo | `ZALO_APP_ID`, `ZALO_APP_SECRET` hoặc `ZALO_APP_SECRET_FILE` |
| ZaloPay sandbox | `PAYMENT_MODE=sandbox`, `PAYMENT_PUBLIC_ORIGIN`, `ZALOPAY_APP_ID`, `ZALOPAY_KEY1`, `ZALOPAY_KEY2` |

ZaloPay cũng hỗ trợ `ZALOPAY_KEY1_FILE` và `ZALOPAY_KEY2_FILE`; đường dẫn `_FILE` phải tồn tại bên trong container. Không đặt đồng thời giá trị trực tiếp và `_FILE` cho cùng một secret. Không có khóa ví nào thì giữ `PAYMENT_MODE=off`.

Với bản Netlify hiện tại, đăng ký các URL:

| Mục đích | URL |
| --- | --- |
| Google callback | `https://aura-store-vn.netlify.app/api/v1/auth/social/google/callback` |
| Zalo callback | `https://aura-store-vn.netlify.app/api/v1/auth/social/zalo/callback` |
| ZaloPay callback | `https://aura-store-vn.netlify.app/api/v1/payments/zalopay/callback` |

`APP_ORIGIN` và `PAYMENT_PUBLIC_ORIGIN` phải là origin HTTPS công khai phù hợp; callback phải đến được backend qua proxy. Nếu đổi tên miền, cập nhật biến backend, callback trên nhà cung cấp và xác minh tên miền Zalo tương ứng. Meta/file xác minh Zalo hiện nằm trong `frontend/index.html` và `frontend/public/`; khi dùng ứng dụng/tên miền khác, dùng nội dung xác minh do Zalo cấp cho cấu hình đó.

Google dùng email đã xác minh; Zalo dùng ID/tên và email nội bộ không nhận thư. Khách Zalo cần bổ sung thông tin giao hàng và email thật nhận xác nhận/bill khi checkout. Xem [đăng nhập Google/Zalo](docs/SOCIAL_LOGIN.md), [thanh toán sandbox](docs/WALLET_PAYMENTS.md) và [file mẫu thanh toán](deploy/payment-sandbox.env.example). Các hướng dẫn MoMo trong tài liệu tích hợp là phần kỹ thuật còn lưu, không phải lựa chọn trên checkout hiện tại.

## Cấu hình gửi email cho bản chạy riêng

Ứng dụng vẫn chạy catalog, tài khoản mật khẩu và COD khi chưa có SMTP; chức năng quên mật khẩu qua email sẽ báo chưa sẵn sàng. Để bật email, cấu hình các biến **backend** theo [backend/.env.example](backend/.env.example):

| Biến | Mục đích |
| --- | --- |
| `MAIL_ENABLED=true` | Bật worker gửi thư và khôi phục mật khẩu qua email |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Gmail: `smtp.gmail.com`, `465`, `true`; cổng `587` dùng STARTTLS với `SMTP_SECURE=false` |
| `SMTP_USER`, `MAIL_FROM` | Gmail gửi thư; dùng cùng địa chỉ cho hai biến khi dùng Gmail |
| `SMTP_PASSWORD_FILE` | Tệp Mật khẩu ứng dụng Gmail, không dùng mật khẩu đăng nhập Gmail chính |
| `MAIL_RESET_KEY_FILE` | Tệp khóa riêng gồm 64 ký tự hex, tạo từ 32 byte ngẫu nhiên; giữ nguyên qua các lần deploy |

Backend Node đọc `backend/.env`; với Docker, thêm `env_file` và các secret mount trong override riêng dưới `deploy/secrets/`. Đường dẫn `_FILE` phải tồn tại **trong container**. Có thể dùng `SMTP_PASSWORD`/`MAIL_RESET_KEY` từ môi trường secret thay cho tệp, nhưng không đặt cả hai cách cho cùng một khóa. Không đưa khóa vào React, `VITE_*`, thư mục publish hoặc Git.

Database mới được initializer áp dụng đầy đủ migration. Khi nâng cấp database đã có, sao lưu trước và chạy migration `013_transactional_email.sql` bằng tài khoản có quyền DDL; không seed/restore hay cấp DDL cho tài khoản runtime. Migration thêm hàng đợi email và token reset, không tự gửi lại thư/bill của tài khoản hoặc đơn cũ trước lần nâng cấp.

Worker đọc hàng đợi mỗi 10 giây và thử gửi lại có giới hạn khi SMTP lỗi. Khóa sự kiện ngăn checkout/callback lặp tạo thêm bản ghi email; SMTP vẫn có khả năng giao thư trùng nếu tiến trình dừng sau khi nhà cung cấp nhận thư nhưng trước khi lưu trạng thái `SENT`.

Hướng dẫn tạo Gmail, giữ khóa reset, theo dõi hàng đợi và thử gửi thư thật: [Email giao dịch](docs/TRANSACTIONAL_EMAIL.md).

## Build và cập nhật Netlify

[`netlify.toml`](netlify.toml) đang đặt:

- Build: `npm --prefix frontend ci && npm --prefix frontend run build:api`.
- Publish directory: `frontend/dist-api`.
- Node.js: `24`.
- Proxy `/api/*` và `/health/*` sang backend HTTPS Azure; không còn phụ thuộc ngrok.
- Fallback các đường dẫn frontend về `index.html`.

Build API rồi liên kết **site hiện có** trong tài khoản Netlify trước khi deploy thủ công:

```sh
npm --prefix frontend ci
npm run build:api
npx netlify login
npx netlify link
npx netlify deploy --prod --no-build --dir frontend/dist-api
```

Chọn site `aura-store-vn` khi link; `.netlify/` đã được Git ignore. Bản hiện tại deploy thủ công; push GitHub chưa tự cập nhật Netlify nếu chưa cấu hình liên kết Git/continuous deployment.

**Không dùng `npm run build` để deploy bản API:** lệnh đó build chế độ demo vào `frontend/dist`. Dùng `build:api` hoặc `build:release` cho ứng dụng nối backend.

Nếu đổi endpoint backend Azure, sửa proxy trong `netlify.toml`, build/deploy lại và kiểm tra `/health/ready`, đăng nhập, ảnh và checkout. Backend hiện đã chạy trên Azure; chỉ deploy Netlify sẽ không cập nhật image backend. Quy trình cập nhật backend nằm trong [bàn giao Azure](docs/AZURE_HOSTING.md).

## Kiểm tra và build

Sau khi cài dependency frontend:

```sh
npm test
npm run typecheck
npm run test:catalog
npm run test:deployment
npm --prefix frontend run test:boundary
```

`test:catalog` cần cả dependency backend để đọc validator sản phẩm. Kiểm thử backend cần Docker stack local cùng các secret SQL đã sẵn sàng. Runner dùng database `AuraTest_*` tạm, không dùng database chính làm fixture:

```sh
npm run test:backend:docker
```

Build frontend/backend ngoài Docker cần cài dependency backend; với SQL authentication trên macOS/Linux có thể bỏ install scripts của driver Windows:

```sh
npm --prefix backend ci --ignore-scripts
npm run build:release
```

Windows Authentication cần driver native/ODBC và thiết lập riêng; xem [backend](backend/README.md).

Kết quả kiểm tra ngày **01/12/2026**: **44/44 frontend**, **113/113 backend** (gồm 13 bài kiểm thử email), backend typecheck và kiểm tra ranh giới API/demo đạt. Trong đợt triển khai email, Azure đã gửi thành công 8 thư kiểm thử qua Gmail, người vận hành xác nhận nhận thư; 29 kiểm tra API trên hosting và 5 đường dẫn SPA đạt. Migration thêm hai bảng email đã được sao lưu và đối chiếu toàn bộ nội dung 18 bảng cũ không thay đổi.

Kiểm thử tự động dùng sender/gateway giả và database QA riêng; kiểm thử SMTP thật được thực hiện riêng với hộp thư được chỉ định. Bill ZaloPay trong đợt kiểm thử email dùng gateway mô phỏng, không phải giao dịch thanh toán thực tế hay chứng nhận merchant production.

## Đường dẫn và tài liệu

| Khu vực | Đường dẫn chính |
| --- | --- |
| Cửa hàng | `/`, `/search`, `/iphone`, `/ipad`, `/mac`, `/watch`, `/airpods`, `/product/:slug` |
| Mua hàng | `/cart`, `/checkout`, `/order-confirmation/:id` |
| Khách hàng | `/register`, `/login`, `/forgot-password`, `/reset-password`, `/account`, `/account/security`, `/account/orders`, `/account/orders/:id` |
| Quản trị | `/admin/login`, `/admin/forgot-password`, `/admin/reset-password`, `/admin`, `/admin/products`, `/admin/categories`, `/admin/users`, `/admin/customers`, `/admin/orders`, `/admin/reports`, `/admin/security` |

- `frontend/src`: giao diện, routes, API adapter, giỏ hàng và chế độ demo riêng.
- `backend/src`, `backend/migrations`: Express, xác thực, catalog, đơn hàng, thanh toán và schema SQL Server.
- `deploy/`: Docker, dữ liệu catalog, công cụ nhập và kiểm thử triển khai.
- [AirPods và nguồn catalog](docs/AIRPODS_CATALOG.md) · [nhập catalog](docs/CATALOG_IMPORT.md).
- [Docker chi tiết](docs/BACKEND_B5_DOCKER.md) · [backup/restore](docs/BACKEND_B5_RECOVERY.md) · [triển khai Linux](docs/STAGING_HOST_RUNBOOK.md).
- [Bản demo SQL riêng cổng 4001](docs/LOCAL_DEMO.md) · [hướng dẫn test tay](docs/MANUAL_TEST_GUIDE.md).
- [Báo cáo và slide đồ án](docs/submission/README.md).
- [Email: SMTP, đặt lại mật khẩu, xác nhận đơn và bill](docs/TRANSACTIONAL_EMAIL.md).

Các tài liệu theo giai đoạn trong `docs/`, `backend/README.md` và `frontend/README.md` còn giữ lịch sử triển khai; ưu tiên trạng thái và cách chạy trong README gốc này khi có khác biệt. Aura là dự án học tập, không phải website đại lý Apple được xác nhận. Giá/tồn kho mẫu và sandbox dùng cho thử nghiệm.
