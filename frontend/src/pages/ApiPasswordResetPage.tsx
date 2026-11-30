import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { request } from '../services/api/http';
import { PASSWORD_HINT, PASSWORD_PATTERN } from '../domain/password';
import { Input } from '../components/common/FormControls';
import { Button } from '../components/common/Button';
export default function ApiPasswordResetPage() {
 const location = useLocation(), admin = location.pathname.startsWith('/admin'), resetting = location.pathname.endsWith('/reset-password');
 const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '');
 const [busy,setBusy] = useState(false), [error,setError] = useState(''), [done,setDone] = useState(false), [message,setMessage] = useState('');
 const base = admin ? '/admin/auth' : '/auth', login = admin ? '/admin/login' : '/login';
 useEffect(() => {
  // Fragment tokens never reach HTTP logs/referrers; remove from browser history after loading.
  if (window.location.hash) window.history.replaceState(null,'',window.location.pathname + window.location.search);
  const meta = document.createElement('meta'); meta.name = 'referrer'; meta.content = 'no-referrer'; document.head.append(meta);
  return () => meta.remove();
 }, []);
 async function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault(); if (busy) return;
  const fields = new FormData(event.currentTarget); setBusy(true); setError('');
  try {
   if (resetting) {
    if (fields.get('newPassword') !== fields.get('confirm')) throw Error('Mật khẩu xác nhận chưa khớp.');
    await request(`${base}/reset-password`, { method:'POST',body:{ token,newPassword:fields.get('newPassword') } });
    setMessage('Đã đặt lại mật khẩu. Các phiên đăng nhập cũ đã kết thúc. Hãy đăng nhập bằng mật khẩu mới.');
   } else {
    const result = await request<{ message:string }>(`${base}/forgot-password`, { method:'POST',body:{email:fields.get('email')} }); setMessage(result.message);
   }
   setDone(true);
  } catch (e) { setError(e instanceof Error ? e.message : 'Chưa xử lý được yêu cầu.'); } finally { setBusy(false); }
 }
 return <section className="ui-container max-w-xl py-12 sm:py-20"><div className="ui-panel space-y-6 p-6 sm:p-9"><p className="text-sm font-bold text-accent">AURA / BẢO MẬT TÀI KHOẢN</p><h1 className="ui-page-title">{resetting ? 'Đặt lại mật khẩu' : 'Quên mật khẩu'}</h1>
 {done ? <p role="status" className="text-sm leading-7">{message}{!resetting && ' Kiểm tra cả thư mục Spam. Liên kết có hiệu lực trong 30 phút.'}</p> : resetting && !token ? <p role="alert" className="text-sm text-danger">Thiếu liên kết đặt lại mật khẩu. Hãy mở liên kết trong email hoặc yêu cầu liên kết mới.</p> : <form onSubmit={submit} className="space-y-5">{!resetting && <p className="text-sm leading-6 text-secondary">Nhập email tài khoản đã đăng ký bằng mật khẩu. Nếu bạn đăng nhập bằng Google/Zalo, hãy tiếp tục sử dụng phương thức đó.</p>}{error && <p role="alert" className="text-sm text-danger">{error}</p>}<fieldset disabled={busy} className="space-y-5">{resetting ? <><Input name="newPassword" label="Mật khẩu mới" type="password" required minLength={8} maxLength={128} pattern={PASSWORD_PATTERN} title={PASSWORD_HINT} hint={PASSWORD_HINT} autoComplete="new-password" /><Input name="confirm" label="Nhập lại mật khẩu mới" type="password" required maxLength={128} autoComplete="new-password" /></> : <Input name="email" label="Email tài khoản" type="email" autoComplete="email" required maxLength={254} />}<Button type="submit" fullWidth loading={busy}>{resetting ? 'Lưu mật khẩu mới' : 'Gửi liên kết đặt lại mật khẩu'}</Button></fieldset></form>}
 <div className="flex flex-wrap gap-5 text-sm font-semibold text-accent"><Link to={login}>Về đăng nhập</Link>{resetting && <Link to={admin ? '/admin/forgot-password' : '/forgot-password'}>Yêu cầu liên kết mới</Link>}</div></div></section>;
}
