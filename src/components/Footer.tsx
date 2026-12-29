import React from 'react';
import { LandingCMS } from '../types';
import { buildWaUrl } from '../utils/whatsapp';

interface FooterProps {
  cms: LandingCMS;
}

export const Footer: React.FC<FooterProps> = ({ cms }) => {
  const adminWa = (cms.waAdmin || '').trim();

  return (
    <footer className="bg-slate-950 text-slate-400 py-8 border-t border-slate-900 text-center text-xs no-print mt-auto">
      <div className="max-w-7xl mx-auto px-4 space-y-3">
        <div className="flex flex-wrap justify-center items-center gap-x-2 gap-y-1 text-emerald-400 font-bold text-sm">
          <i className="fa-solid fa-kaaba shrink-0"></i>
          <span className="break-words">{cms.namaPesantren.toUpperCase()}</span>
        </div>
        <p className="text-slate-400 break-words">
          &copy; {new Date().getFullYear()} {cms.namaPesantren}. Hak Cipta Dilindungi Undang-Undang.
        </p>
        <p className="text-[11px] text-slate-500 max-w-3xl mx-auto leading-relaxed break-words">
          {cms.alamat} &bull; Telp/WA: {cms.telpWA} &bull; Email: {cms.email}
        </p>
        {adminWa && (
          <div className="flex justify-center">
            <a
              href={buildWaUrl(
                adminWa,
                `Assalamu'alaikum Admin ${cms.namaPesantren}, saya ingin bertanya terkait SIPONDOK.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full flex-wrap justify-center items-center gap-1.5 bg-green-900/50 hover:bg-green-800/70 text-green-300 border border-green-700/60 px-3.5 py-1.5 rounded-full text-[11px] font-semibold transition break-words"
            >
              <i className="fa-brands fa-whatsapp text-sm text-green-400 shrink-0"></i>
              <span>WA Resmi Admin: {adminWa}</span>
            </a>
          </div>
        )}
        <div className="pt-2 text-[10px] text-slate-600 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>Sistem Manajemen Pesantren Terpadu</span>
          <span className="hidden sm:inline">&bull;</span>
          <span>Ditenagai Google Gemini 3.8 Flash</span>
        </div>
      </div>
    </footer>
  );
};
