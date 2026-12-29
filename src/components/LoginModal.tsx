import React, { useState, useEffect } from 'react';
import { RoleType } from '../types';
import { signInWithGoogle, signInWithEmail, sendResetPassword } from '../firebase';
import { buildWaUrl } from '../utils/whatsapp';

interface LoginModalProps {
  isOpen: boolean;
  role: RoleType;
  adminWa?: string;
  onClose: () => void;
  onAuthSuccess: (requestedRole: RoleType) => void;
  onShowToast: (msg: string, type: 'info' | 'success' | 'error' | 'warning') => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  role,
  adminWa,
  onClose,
  onAuthSuccess,
  onShowToast,
}) => {
  const [adminMethod, setAdminMethod] = useState<'google' | 'password'>('google');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setAdminMethod('google');
      setEmail('');
      setPassword('');
      setShowPassword(false);
      setErrorMsg('');
      setIsLoading(false);
    }
  }, [isOpen, role]);

  if (!isOpen) return null;

  const isAdminRole = role === 'admin';

  const getRoleMeta = () => {
    if (role === 'admin') {
      return {
        title: 'Login Admin Pondok',
        badge: 'Akun Google Resmi atau Email & Password',
        iconBg: 'bg-emerald-100 text-emerald-800',
        icon: 'fa-user-shield',
        btnBg: 'bg-emerald-800 hover:bg-emerald-900',
        accentRing: 'focus:ring-emerald-500',
        noticeBg: 'bg-emerald-50/80 border-emerald-200 text-emerald-900',
        noticeText:
          adminMethod === 'google'
            ? 'Password akun Google hanya dimasukkan di jendela resmi Google (bukan di formulir aplikasi ini).'
            : 'Gunakan email resmi Admin & password aplikasi (Firebase Auth). Berbeda dari password akun Google Anda.',
      };
    }
    if (role === 'guru') {
      return {
        title: 'Login Portal Guru & Ustadz',
        badge: 'Gunakan Akun dari Admin Pondok',
        iconBg: 'bg-blue-100 text-blue-700',
        icon: 'fa-chalkboard-user',
        btnBg: 'bg-blue-600 hover:bg-blue-700',
        accentRing: 'focus:ring-blue-500',
        noticeBg: 'bg-blue-50/80 border-blue-200 text-blue-900',
        noticeText:
          'Akun login Guru (Email & Kata Sandi) dibuat dan diberikan oleh Admin Pondok. Tidak menggunakan Login Google.',
      };
    }
    return {
      title: 'Login Portal Wali Santri',
      badge: 'Gunakan Akun dari Admin Pondok',
      iconBg: 'bg-purple-100 text-purple-700',
      icon: 'fa-users-between-lines',
      btnBg: 'bg-purple-600 hover:bg-purple-700',
      accentRing: 'focus:ring-purple-500',
      noticeBg: 'bg-purple-50/80 border-purple-200 text-purple-900',
      noticeText:
        'Akun login Wali Santri (Email & Kata Sandi) dibuat dan diberikan oleh Admin Pondok. Tidak menggunakan Login Google.',
    };
  };

  const formatAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user') return 'Jendela login Google ditutup sebelum selesai.';
    if (code === 'auth/popup-blocked') return 'Popup diblokir browser. Izinkan popup untuk situs ini.';
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return isAdminRole
        ? 'Email atau password tidak sesuai. Jika belum pernah membuat password aplikasi, masuk lewat Google lalu atur di tab Akun Admin.'
        : 'Email atau kata sandi tidak sesuai. Pastikan akun sudah dibuat oleh Admin.';
    }
    if (code === 'auth/invalid-email') {
      return 'Format email tidak valid.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Provider Email/Password belum diaktifkan di Firebase Console → Authentication → Sign-in method.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Terlalu banyak percobaan login. Tunggu beberapa saat sebelum mencoba lagi.';
    }
    return 'Gagal masuk melalui Firebase Authentication. Pastikan koneksi internet aktif.';
  };

  const handleGoogleLogin = async () => {
    if (!isAdminRole) return;
    setErrorMsg('');
    setIsLoading(true);
    try {
      await signInWithGoogle();
      onAuthSuccess(role);
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLoading(true);
    try {
      await signInWithEmail(email, password);
      onAuthSuccess(role);
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setErrorMsg('Masukkan email akun Anda terlebih dahulu untuk mengirim tautan reset / atur kata sandi.');
      return;
    }
    setErrorMsg('');
    setIsLoading(true);
    try {
      await sendResetPassword(email);
      onShowToast('Tautan reset / atur password telah dikirim ke email tersebut.', 'success');
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setIsLoading(false);
    }
  };

  const meta = getRoleMeta();

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-sm w-full max-h-[92vh] overflow-y-auto p-6 sm:p-7 shadow-2xl relative border border-slate-100 transition-all my-auto">
        {/* Close Button */}
        <button
          onClick={onClose}
          type="button"
          aria-label="Tutup dialog login"
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-100 transition cursor-pointer"
        >
          <i className="fa-solid fa-xmark text-base"></i>
        </button>

        {/* Header Icon */}
        <div
          className={`w-14 h-14 rounded-2xl ${meta.iconBg} mx-auto flex items-center justify-center text-2xl mb-3 shadow-inner`}
        >
          <i className={`fa-solid ${meta.icon}`}></i>
        </div>

        <h3 className="text-lg font-bold text-slate-800 text-center">{meta.title}</h3>
        <p className="text-[11px] text-slate-500 text-center mb-4">{meta.badge}</p>

        {/* Admin Auth Method Tabs (Google Official vs Firebase Email & Password) */}
        {isAdminRole && (
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl mb-4 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setAdminMethod('google');
                setErrorMsg('');
              }}
              className={`py-1.5 rounded-lg transition cursor-pointer ${
                adminMethod === 'google'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Google Resmi
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminMethod('password');
                setErrorMsg('');
              }}
              className={`py-1.5 rounded-lg transition cursor-pointer ${
                adminMethod === 'password'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Email &amp; Sandi
            </button>
          </div>
        )}

        {/* Security Notice */}
        <div className={`border rounded-2xl p-3 mb-4 text-[11px] space-y-1 ${meta.noticeBg}`}>
          <div className="flex items-center space-x-1.5 font-bold">
            <i className="fa-solid fa-shield-halved"></i>
            <span>Dilindungi Firebase Authentication</span>
          </div>
          <p className="text-[10.5px] leading-relaxed opacity-90">{meta.noticeText}</p>
        </div>

        {errorMsg && (
          <div className="mb-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-2.5 text-[11px] leading-relaxed">
            <i className="fa-solid fa-circle-exclamation mr-1.5"></i>
            {errorMsg}
          </div>
        )}

        {isAdminRole && adminMethod === 'google' ? (
          <div className="space-y-3">
            <button
              type="button"
              disabled={isLoading}
              onClick={handleGoogleLogin}
              className="w-full bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold py-3 px-4 rounded-xl shadow-xs hover:shadow transition cursor-pointer flex items-center justify-center gap-2.5 text-xs disabled:opacity-60"
            >
              {isLoading ? (
                <i className="fa-solid fa-spinner animate-spin text-emerald-700"></i>
              ) : (
                <i className="fa-brands fa-google text-base text-rose-500"></i>
              )}
              <span>{isLoading ? 'Menghubungkan...' : 'Masuk dengan Akun Google Resmi'}</span>
            </button>
            <p className="text-[10.5px] text-slate-500 text-center leading-relaxed">
              Google akan meminta email dan password resmi Anda secara langsung di jendela aman milik Google (mendukung verifikasi 2 langkah).
            </p>
          </div>
        ) : (
          <form onSubmit={handleEmailLogin} className="space-y-3.5 text-xs" autoComplete="on">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {isAdminRole
                  ? 'Email Resmi Admin:'
                  : `Email Akun ${role === 'guru' ? 'Guru' : 'Wali'} (dari Admin):`}
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400 pointer-events-none">
                  <i className="fa-solid fa-envelope text-xs"></i>
                </span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={
                    isAdminRole
                      ? 'pesantrenku.miful@gmail.com'
                      : role === 'guru'
                      ? 'guru@sipondok.miful.id'
                      : 'wali.202401@sipondok.miful.id'
                  }
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`w-full bg-slate-50 border border-slate-300 rounded-xl py-2.5 pl-9 pr-3 text-slate-800 font-medium placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:ring-2 ${meta.accentRing} transition`}
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {isAdminRole ? 'Password Aplikasi (Firebase Auth):' : 'Kata Sandi:'}
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400 pointer-events-none">
                  <i className="fa-solid fa-lock text-xs"></i>
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`w-full bg-slate-50 border border-slate-300 rounded-xl py-2.5 pl-9 pr-10 text-slate-800 font-medium placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 ${meta.accentRing} transition`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  tabIndex={-1}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={showPassword ? 'Sembunyikan Kata Sandi' : 'Tampilkan Kata Sandi'}
                >
                  <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'} text-xs`}></i>
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleForgotPassword}
                className="text-[11px] font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
              >
                {isAdminRole ? 'Lupa / Atur password?' : 'Lupa kata sandi?'}
              </button>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className={`w-full ${meta.btnBg} text-white font-bold py-3 rounded-xl shadow-md hover:shadow-lg transition cursor-pointer flex items-center justify-center space-x-2 disabled:opacity-60`}
            >
              {isLoading && <i className="fa-solid fa-spinner animate-spin"></i>}
              <span>{isLoading ? 'Memverifikasi...' : 'Masuk Portal'}</span>
            </button>

            <p className="text-[10px] text-slate-400 text-center leading-relaxed">
              {isAdminRole
                ? 'Jangan masukkan password akun Google asli di sini. Gunakan password khusus aplikasi (aktifkan Email/Password di Firebase Console).'
                : 'Belum punya akun atau lupa sandi? Hubungi Admin Pondok untuk dibuatkan atau direset.'}
            </p>

            {!isAdminRole && adminWa?.trim() && (
              <div className="pt-1 text-center">
                <a
                  href={buildWaUrl(
                    adminWa,
                    `Assalamu'alaikum Admin Pondok, saya memerlukan bantuan akun login ${
                      role === 'guru' ? 'Guru' : 'Wali Santri'
                    } di SIPONDOK.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 bg-green-50 hover:bg-green-100 text-green-700 border border-green-200 px-3.5 py-2 rounded-xl text-[11px] font-bold transition"
                >
                  <i className="fa-brands fa-whatsapp text-sm text-green-600"></i>
                  <span>Hubungi WA Resmi Admin ({adminWa.trim()})</span>
                </a>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
