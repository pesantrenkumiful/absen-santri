import React, { useState, useRef, useEffect } from 'react';
import { ActiveUser, LandingCMS, RoleType, AdminTab, GuruTab, WaliTab } from '../types';

interface HeaderProps {
  cms: LandingCMS;
  currentUser: ActiveUser | null;
  isFirebaseConnected?: boolean;
  activeTab?: AdminTab | GuruTab | WaliTab;
  unreadCount?: number;
  onSelectTab?: (tab: string) => void;
  onOpenApiKey?: () => void;
  onSelectRole: (role: RoleType) => void;
  onLogout: () => void;
  onSwitchRole: () => void;
}

interface PortalMenuItem {
  id: string;
  label: string;
  icon: string;
  accentClass: string;
  activeBgClass: string;
  badge?: number;
}

export const Header: React.FC<HeaderProps> = ({
  cms,
  currentUser,
  isFirebaseConnected = false,
  activeTab,
  unreadCount = 0,
  onSelectTab,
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

  const handleTabClick = (tabId: string) => {
    setIsMenuOpen(false);
    onSelectTab?.(tabId);
  };

  const adminMenuItems: PortalMenuItem[] = [
    {
      id: 'santri',
      label: 'Data Santri',
      icon: 'fa-solid fa-graduation-cap',
      accentClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20',
      activeBgClass: 'bg-emerald-800/80 text-white border border-emerald-500/40',
    },
    {
      id: 'cms',
      label: 'Tampilan Depan',
      icon: 'fa-solid fa-sliders',
      accentClass: 'bg-amber-500/15 text-amber-300 border-amber-500/20',
      activeBgClass: 'bg-emerald-800/80 text-white border border-emerald-500/40',
    },
    {
      id: 'guru',
      label: 'Akun Guru',
      icon: 'fa-solid fa-chalkboard-user',
      accentClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20',
      activeBgClass: 'bg-emerald-800/80 text-white border border-emerald-500/40',
    },
    {
      id: 'wali',
      label: 'Akun Wali',
      icon: 'fa-solid fa-users',
      accentClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20',
      activeBgClass: 'bg-emerald-800/80 text-white border border-emerald-500/40',
    },
    {
      id: 'pelanggaran',
      label: 'Pelanggaran',
      icon: 'fa-solid fa-triangle-exclamation',
      accentClass: 'bg-rose-500/15 text-rose-300 border-rose-500/20',
      activeBgClass: 'bg-emerald-800/80 text-white border border-emerald-500/40',
    },
    {
      id: 'rekap',
      label: 'Rekap Absen',
      icon: 'fa-solid fa-clipboard-check',
      accentClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20',
      activeBgClass: 'bg-emerald-800/80 text-white border border-emerald-500/40',
    },
    {
      id: 'chat',
      label: 'Pesan Wali',
      icon: 'fa-solid fa-comments',
      accentClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20',
      activeBgClass: 'bg-emerald-800/80 text-white border border-emerald-500/40',
      badge: unreadCount,
    },
    {
      id: 'laporan',
      label: 'Cetak PDF + AI',
      icon: 'fa-solid fa-file-pdf',
      accentClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20',
      activeBgClass: 'bg-emerald-800/80 text-white border border-emerald-500/40',
    },
    {
      id: 'akun_admin',
      label: 'Akun Admin',
      icon: 'fa-solid fa-user-gear',
      accentClass: 'bg-amber-500/15 text-amber-300 border-amber-500/20',
      activeBgClass: 'bg-slate-800 text-white border border-amber-400/40',
    },
  ];

  const guruMenuItems: PortalMenuItem[] = [
    {
      id: 'absen',
      label: 'Presensi Harian',
      icon: 'fa-solid fa-clipboard-user',
      accentClass: 'bg-blue-500/15 text-blue-300 border-blue-500/20',
      activeBgClass: 'bg-blue-700/80 text-white border border-blue-400/40',
    },
    {
      id: 'qr_scan',
      label: 'Scan Presensi QR (1x)',
      icon: 'fa-solid fa-qrcode',
      accentClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20',
      activeBgClass: 'bg-emerald-700/80 text-white border border-emerald-400/40',
    },
    {
      id: 'pelanggaran',
      label: 'Catat Pelanggaran & AI',
      icon: 'fa-solid fa-pen-to-square',
      accentClass: 'bg-blue-500/15 text-blue-300 border-blue-500/20',
      activeBgClass: 'bg-blue-700/80 text-white border border-blue-400/40',
    },
    {
      id: 'chat',
      label: 'Pesan Wali',
      icon: 'fa-solid fa-comments',
      accentClass: 'bg-blue-500/15 text-blue-300 border-blue-500/20',
      activeBgClass: 'bg-blue-700/80 text-white border border-blue-400/40',
      badge: unreadCount,
    },
  ];

  const waliMenuItems: PortalMenuItem[] = [
    {
      id: 'dashboard',
      label: 'Ringkasan & Kedisiplinan',
      icon: 'fa-solid fa-chart-pie',
      accentClass: 'bg-purple-500/15 text-purple-300 border-purple-500/20',
      activeBgClass: 'bg-purple-700/80 text-white border border-purple-400/40',
    },
    {
      id: 'chat',
      label: 'Chat Ustadz / Admin',
      icon: 'fa-solid fa-comments',
      accentClass: 'bg-purple-500/15 text-purple-300 border-purple-500/20',
      activeBgClass: 'bg-purple-700/80 text-white border border-purple-400/40',
    },
    {
      id: 'ai',
      label: 'AI Parenting Islami',
      icon: 'fa-solid fa-brain',
      accentClass: 'bg-purple-500/15 text-purple-300 border-purple-500/20',
      activeBgClass: 'bg-purple-700/80 text-white border border-purple-400/40',
    },
  ];

  const portalMenuTitle =
    currentUser?.role === 'admin'
      ? 'Menu Admin Pondok'
      : currentUser?.role === 'guru'
      ? 'Menu Portal Guru'
      : 'Menu Wali Santri';

  const portalMenuColor =
    currentUser?.role === 'admin'
      ? 'text-emerald-400/90'
      : currentUser?.role === 'guru'
      ? 'text-blue-400/90'
      : 'text-purple-400/90';

  const portalStatusDot =
    currentUser?.role === 'admin'
      ? 'bg-emerald-400'
      : currentUser?.role === 'guru'
      ? 'bg-blue-400'
      : 'bg-purple-400';

  const portalBannerBg =
    currentUser?.role === 'admin'
      ? 'bg-emerald-950/90 border-emerald-800/40'
      : currentUser?.role === 'guru'
      ? 'bg-blue-950/90 border-blue-800/40'
      : 'bg-purple-950/90 border-purple-800/40';

  const activePortalItems =
    currentUser?.role === 'admin'
      ? adminMenuItems
      : currentUser?.role === 'guru'
      ? guruMenuItems
      : currentUser?.role === 'wali'
      ? waliMenuItems
      : [];

  return (
    <header className="bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-950 text-white shadow-md sticky top-0 z-30 no-print border-b border-emerald-800/30 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2 h-16">
          {/* Brand Logo & Title */}
          <div
            className="flex items-center space-x-2.5 sm:space-x-3 cursor-pointer select-none group min-w-0 flex-1"
            onClick={onSwitchRole}
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-white shadow-md font-bold text-lg sm:text-xl border border-emerald-300/30 shrink-0 group-hover:scale-105 transition-transform">
              <i className="fa-solid fa-kaaba"></i>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <span className="font-extrabold text-sm sm:text-lg tracking-wider text-white shrink-0">
                  SIPONDOK
                </span>
                <span className="text-emerald-500/50 hidden sm:inline shrink-0">|</span>
                <span className="text-xs sm:text-sm font-semibold text-emerald-100 truncate min-w-0">
                  {cms.namaPesantren}
                </span>
                {isFirebaseConnected && (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-300/90 font-medium shrink-0"
                    title="Database Cloud Firestore Aktif & Tersinkronkan"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span className="hidden lg:inline text-[10px] uppercase tracking-wider text-emerald-300/70 font-semibold">
                      Live
                    </span>
                  </span>
                )}
              </div>
              <p className="text-[10px] sm:text-[11px] text-emerald-200/70 truncate max-w-full font-normal">
                {cms.tagline}
              </p>
            </div>
          </div>

          {/* Controls & Hamburger Menu */}
          <div className="flex items-center space-x-2 sm:space-x-2.5 shrink-0">
            {currentUser && (
              <div className="hidden sm:flex items-center space-x-2 bg-slate-900/60 px-3 py-1.5 rounded-xl border border-emerald-700/30 text-xs">
                <span className={`w-2 h-2 rounded-full ${portalStatusDot}`}></span>
                <span className="font-medium text-emerald-100 max-w-[150px] truncate">
                  {currentUser.role === 'admin'
                    ? 'Admin: ' + currentUser.name
                    : currentUser.role === 'guru'
                    ? 'Ustadz: ' + currentUser.name
                    : 'Wali: ' + currentUser.name}
                </span>
              </div>
            )}

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setIsMenuOpen((prev) => !prev)}
                className="flex items-center justify-center w-10 h-10 rounded-xl bg-emerald-900/70 hover:bg-emerald-800 text-emerald-100 border border-emerald-700/50 shadow-xs transition cursor-pointer relative"
                aria-label="Buka menu navigasi"
                aria-expanded={isMenuOpen}
                aria-haspopup="menu"
                title={currentUser ? portalMenuTitle : 'Menu Login & E-raport'}
              >
                <i className={`fa-solid ${isMenuOpen ? 'fa-xmark' : 'fa-bars'} text-base`}></i>
                {currentUser && unreadCount > 0 && !isMenuOpen && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-slate-950">
                    {unreadCount}
                  </span>
                )}
              </button>

              {isMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-[min(18rem,calc(100vw-1.5rem))] max-h-[calc(100vh-5rem)] overflow-y-auto rounded-2xl bg-slate-900/95 backdrop-blur-md border border-emerald-700/40 shadow-2xl z-50 text-left"
                >
                  {currentUser ? (
                    <>
                      {/* INSIDE PORTAL: Active User Banner */}
                      <div className={`px-4 py-3 border-b ${portalBannerBg}`}>
                        <div className="flex items-center space-x-2.5">
                          <span className={`w-2.5 h-2.5 rounded-full ${portalStatusDot} shrink-0`}></span>
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-wider text-slate-300/80 font-semibold">
                              {currentUser.role === 'admin'
                                ? 'Portal Admin Pondok'
                                : currentUser.role === 'guru'
                                ? 'Portal Guru & Ustadz'
                                : 'Portal Wali Santri'}
                            </p>
                            <p className="text-xs font-bold text-white truncate">
                              {currentUser.name}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* INSIDE PORTAL: Portal-Specific Navigation Menu */}
                      <div className="p-2 border-b border-slate-800/90 space-y-0.5">
                        <p className={`px-2.5 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider ${portalMenuColor}`}>
                          {portalMenuTitle}
                        </p>
                        {activePortalItems.map((item) => {
                          const isActive = activeTab === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              role="menuitem"
                              onClick={() => handleTabClick(item.id)}
                              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                                isActive
                                  ? item.activeBgClass
                                  : 'text-slate-200 hover:bg-slate-800/80 hover:text-white border border-transparent'
                              }`}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs shrink-0 ${item.accentClass}`}
                                >
                                  <i className={item.icon}></i>
                                </span>
                                <span className="truncate">{item.label}</span>
                              </span>
                              <span className="flex items-center gap-1.5 shrink-0">
                                {item.badge && item.badge > 0 ? (
                                  <span className="bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none">
                                    {item.badge}
                                  </span>
                                ) : isActive ? (
                                  <i className="fa-solid fa-circle-check text-[11px] text-emerald-300"></i>
                                ) : (
                                  <i className="fa-solid fa-chevron-right text-[10px] text-slate-600"></i>
                                )}
                              </span>
                            </button>
                          );
                        })}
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

                      {/* Session Actions */}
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
                          <i className="fa-solid fa-house text-[11px] text-emerald-300 w-5 text-center"></i>
                          <span>Kembali ke Halaman Depan</span>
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
                          <span>Keluar dari Portal</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      {/* OUTSIDE PORTAL: Not Logged In Banner */}
                      <div className="px-4 py-3 bg-emerald-950/80 border-b border-emerald-800/40">
                        <div className="flex items-center space-x-2 text-xs text-slate-300">
                          <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0"></span>
                          <span className="font-medium">Belum Login — Pilih Menu</span>
                        </div>
                      </div>

                      {/* OUTSIDE PORTAL: Login Portal Section */}
                      <div className="p-2 border-b border-slate-800/90 space-y-0.5">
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

                      {/* OUTSIDE PORTAL: External Link E-raport */}
                      <div className="p-2">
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
                    </>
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


