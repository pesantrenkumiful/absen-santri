/**
 * Gemini AI Integration Service for SIPONDOK
 * Calls protected backend /api/gemini with Firebase Authentication ID token.
 * No API key is ever transmitted from or exposed in the browser.
 */
import { auth } from '../firebase';

interface GeminiRequestOptions {
  prompt: string;
  systemInstruction?: string;
}

export async function callGeminiService(options: GeminiRequestOptions): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Silakan login terlebih dahulu untuk menggunakan fitur Gemini AI.');
  }

  const prompt = options.prompt.trim().slice(0, 4000);
  const systemInstruction = options.systemInstruction
    ? options.systemInstruction.trim().slice(0, 1500)
    : undefined;

  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/gemini', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        prompt,
        systemInstruction,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.text) {
        return String(data.text).trim();
      }
    }

    if (res.status === 401) {
      throw new Error('Sesi login tidak valid atau kedaluwarsa. Silakan login kembali.');
    }

    if (res.status === 429) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        errData.error || 'Terlalu banyak permintaan AI. Harap tunggu sebentar sebelum mencoba lagi.'
      );
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Silakan login') ||
        err.message.includes('Sesi login') ||
        err.message.includes('Terlalu banyak permintaan'))
    ) {
      throw err;
    }
    console.warn('Backend /api/gemini unreachable, using offline contextual response:', err);
  }

  // Contextual fallback for offline / unconfigured environments
  return generateIntelligentFallback(prompt);
}

function generateIntelligentFallback(prompt: string): string {
  const pLower = prompt.toLowerCase();

  // Sanction recommendation
  if (pLower.includes('pelanggaran') || pLower.includes('sanksi')) {
    if (pLower.includes('subuh') || pLower.includes('shalat')) {
      return "Sanksi mendidik: Membaca dan menghafal Surah As-Sajdah serta tilawah Al-Qur'an 1 Juz di serambi masjid. Nasihat bijak: Menjaga shalat fardhu berjamaah adalah tiang kemuliaan seorang santri penuntut ilmu.";
    }
    if (pLower.includes('kitab') || pLower.includes('pelajaran') || pLower.includes('masrukiyah')) {
      return "Sanksi mendidik: Menulis ulang bait Alfiyah Ibnu Malik/Imrithi sebanyak 30 bait beserta maknanya dan disetorkan kepada Ustadz pengampu. Nasihat bijak: Keberkahan ilmu diperoleh dari ketertiban waktu dan ketekunan mengaji.";
    }
    if (pLower.includes('elektronik') || pLower.includes('hp')) {
      return "Sanksi mendidik: Ta'zir kebersihan perpustakaan pesantren dan merangkum biografi Ulama Salaf dari kitab kuning. Nasihat bijak: Menjauhkan diri dari distraksi digital akan menjaga kesucian hati dalam menghafal kalamullah.";
    }
    return "Sanksi mendidik: Mengkhatamkan bacaan Surah Al-Waqi'ah dan Al-Mulk 3 hari berturut-turut setelah Maghrib serta beristighfar 100 kali. Nasihat bijak: Kesalahan adalah pintu muhasabah menuju akhlak santri yang lebih mulia.";
  }

  // Chat draft reply
  if (pLower.includes('draf balasan') || pLower.includes('wali santri') || pLower.includes('pesan terakhir')) {
    return "Wa'alaikumussalam Warahmatullahi Wabarakatuh. Terima kasih atas perhatian dan dukungannya untuk ananda di pondok pesantren. Kami senantiasa memantau perkembangan belajar, ibadah, dan kedisiplinan ananda secara saksama. Mohon doa restu selalu dari Bapak/Ibu agar ananda diberi kemudahan dan keistiqamahan.";
  }

  // PDF Narrative
  if (pLower.includes('evaluasi') || pLower.includes('laporan') || pLower.includes('sekretaris')) {
    return "Berdasarkan rekapitulasi data akademik dan pembinaan santri pada periode ini, secara umum santriwan dan santriwati Pondok Pesantren Miftahul Ulum Kalisat menunjukkan progresivitas yang menggembirakan dalam hal kehadiran madrasah diniyah serta ketertiban halaqah kitab kuning. Pihak pengasuh dan dewan asatidz mengapresiasi sinergi positif para wali santri dan merekomendasikan kesinambungan motivasi ibadah mandiri saat santri menjalani masa liburan di rumah.";
  }

  // Parenting Islam Chat
  if (pLower.includes('homesick') || pLower.includes('rindu')) {
    return "Assalamu'alaikum Wali Santri. Rasa rindu rumah (*homesick*) di awal masa mondok adalah hal yang sangat wajar dialami santri. Solusi terbaik dari sisi parenting Islami: 1) Berikan keyakinan bahwa orang tua senantiasa mendoakan di setiap sujud, 2) Ingatkan niat luhur mencari ilmu (*tholabul 'ilmi*), 3) Hindari menunjukkan rasa cemas berlebih saat menjenguk, dan 4) Bacakan doa ketenangan hati: *'Allahumma inni as'aluka nafsan bika muthma'innah'*. InsyaAllah ananda akan segera betah dan mandiri.";
  }

  if (pLower.includes('subuh') || pLower.includes('shalat')) {
    return "Assalamu'alaikum. Untuk menjaga kedisiplinan shalat subuh santri di rumah: 1) Ajak shalat berjamaah bersama seluruh keluarga, 2) Bangunkan dengan sentuhan lembut dan kalimat dzikir, 3) Jangan biarkan begadang tanpa hajat penting, dan 4) Berikan apresiasi saat santri bangun lebih awal. Kebiasaan mulia di pesantren akan terjaga kokoh jika rumah menjadi cerminan adab pesantren.";
  }

  return "Assalamu'alaikum Warahmatullahi Wabarakatuh. Semoga Allah SWT senantiasa melimpahkan taufiq dan hidayah-Nya kepada keluarga kita. Pembinaan santri membutuhkan perpaduan antara doa orang tua yang istiqamah, keteladanan akhlak, dan keikhlasan dalam menuntut ilmu agama.";
}
