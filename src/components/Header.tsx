import React, { useState, useRef, useEffect } from 'react';
import { ActiveUser, LandingCMS, RoleType } from '../types';

interface HeaderProps {
  cms: LandingCMS;
  currentUser: ActiveUser | null;
  isFirebaseConnected?: boolean;
  onOpenApiKey?: () => void;
  onSelectRole: (role: RoleType) => void;
  onLogout: () => void;
  onSwitchRole: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  cms,
  currentUser,
  isFirebaseConnected = false,
  onSelectRole,
  onLogout,
  onSwitchRole,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handlePortalClick = (role: RoleType) => {
    setIsMenuOpen(false);
    onSelectRole(role);
  };

  return (
    <header className="bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-950 text-white shadow-md sticky top-0 z-30 no-print border-b border-emerald-800/30 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand Logo & Title */}
          <div
            className="flex items-center space-x-3 cursor-pointer select-none group"
            onClick={onSwitchRole}
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-white shadow-md font-bold text-xl border border-emerald-300/30 shrink-0 group-hover:scale-105 transition-transform">
              <i className="fa-solid fa-kaaba"></i>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base sm:text-lg tracking-wider text-white">
                  SIPONDOK
                </span>
                <span className="text-emerald-500/50 hidden sm:inline">|</span>
                <span className="text-xs sm:text-sm font-semibold text-emerald-100 truncate max-w-[200px] sm:max-w-xs">
                  {cms.namaPesantren}
                </span>
                {isFirebaseConnected && (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-300/90 font-medium ml-1"
                    title="Database Cloud Firestore Aktif & Tersinkronkan"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span className="hidden lg:inline text-[10px] uppercase tracking-wider text-emerald-300/70 font-semibold">
                      Live
                    </span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-emerald-200/70 truncate max-w-xs sm:max-w-md font-normal">
                {cms.tagline}
              </p>
            </div>
          </div>

          {/* Controls & Hamburger Menu */}
          <div className="flex items-center space-x-2 sm:space-x-2.5">
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setIsMenuOpen((prev) => !prev)}
                className="flex items-center justify-center w-10 h-10 rounded-xl bg-emerald-900/70 hover:bg-emerald-800 text-emerald-100 border border-emerald-700/50 shadow-xs transition cursor-pointer"
                aria-label="Buka menu navigasi"
                aria-expanded={isMenuOpen}
                aria-haspopup="menu"
                title="Menu"
              >
                <i className={`fa-solid ${isMenuOpen ? 'fa-xmark' : 'fa-bars'} text-base`}></i>
              </button>

              {isMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 rounded-2xl bg-slate-900/95 backdrop-blur-md border border-emerald-700/40 shadow-2xl overflow-hidden z-50 text-left"
                >
                  {/* Active User Info */}
                  <div className="px-4 py-3 bg-emerald-950/80 border-b border-emerald-800/40">
                    {currentUser ? (
                      <div className="flex items-center space-x-2.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0"></span>
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-wider text-emerald-300/80 font-semibold">
                            Sedang Masuk
                          </p>
                          <p className="text-xs font-bold text-white truncate">
                            {currentUser.role === 'admin'
                              ? 'Admin: ' + currentUser.name
                              : currentUser.role === 'guru'
                              ? 'Ustadz: ' + currentUser.name
                              : 'Wali: ' + currentUser.name}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center space-x-2 text-xs text-slate-300">
                        <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0"></span>
                        <span className="font-medium">Belum Login — Pilih Menu</span>
                      </div>
                    )}
                  </div>

                  {/* Login Portal Section */}
                  <div className="p-2 border-b border-slate-800/90">
                    <p className="px-2.5 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-400/90">
                      Login Portal
                    </p>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handlePortalClick('admin')}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-100 hover:bg-emerald-900/60 hover:text-emerald-200 transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/20 flex items-center justify-center text-xs">
                          <i className="fa-solid fa-user-shield"></i>
                        </span>
                        <span>Admin Pondok</span>
                      </span>
                      <i className="fa-solid fa-chevron-right text-[10px] text-slate-500"></i>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handlePortalClick('guru')}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-100 hover:bg-blue-900/40 hover:text-blue-200 transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/20 flex items-center justify-center text-xs">
                          <i className="fa-solid fa-chalkboard-user"></i>
                        </span>
                        <span>Portal Guru</span>
                      </span>
                      <i className="fa-solid fa-chevron-right text-[10px] text-slate-500"></i>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handlePortalClick('wali')}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-100 hover:bg-purple-900/40 hover:text-purple-200 transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-purple-500/15 text-purple-300 border border-purple-500/20 flex items-center justify-center text-xs">
                          <i className="fa-solid fa-users-between-lines"></i>
                        </span>
                        <span>Wali Santri</span>
                      </span>
                      <i className="fa-solid fa-chevron-right text-[10px] text-slate-500"></i>
                    </button>
                  </div>

                  {/* External Link: E-raport */}
                  <div className="p-2 border-b border-slate-800/90">
                    <p className="px-2.5 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-400/90">
                      Layanan Akademik
                    </p>
                    <a
                      href="https://e-raport-madin.vercel.app/"
                      target="_blank"
                      rel="noopener noreferrer"
                      role="menuitem"
                      onClick={() => setIsMenuOpen(false)}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold text-amber-100 hover:bg-amber-500/15 hover:text-amber-200 transition"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/25 flex items-center justify-center text-xs">
                          <i className="fa-solid fa-file-signature"></i>
                        </span>
                        <span>E-raport</span>
                      </span>
                      <i className="fa-solid fa-arrow-up-right-from-square text-[10px] text-amber-300/70"></i>
                    </a>
                  </div>

                  {/* Session Actions (when logged in) */}
                  {currentUser && (
                    <div className="p-2 flex flex-col gap-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsMenuOpen(false);
                          onSwitchRole();
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-emerald-100 hover:bg-emerald-800/70 transition cursor-pointer"
                      >
                        <i className="fa-solid fa-arrows-rotate text-[11px] text-emerald-300 w-5 text-center"></i>
                        <span>Halaman Depan / Ganti Portal</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsMenuOpen(false);
                          onLogout();
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-300 hover:bg-rose-600/20 hover:text-rose-200 transition cursor-pointer"
                      >
                        <i className="fa-solid fa-right-from-bracket text-[11px] w-5 text-center"></i>
                        <span>Keluar</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};

