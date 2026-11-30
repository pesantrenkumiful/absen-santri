import {
  AbsensiRecord,
  SesiAbsen,
  SESI_ABSEN_CONFIG,
  ALL_SESI_ABSEN,
  JadwalAbsenConfig,
  JadwalSesiWindow,
  DEFAULT_JADWAL_ABSEN,
} from '../types';

export const INDONESIAN_MONTHS = [
  { value: '01', name: 'Januari' },
  { value: '02', name: 'Februari' },
  { value: '03', name: 'Maret' },
  { value: '04', name: 'April' },
  { value: '05', name: 'Mei' },
  { value: '06', name: 'Juni' },
  { value: '07', name: 'Juli' },
  { value: '08', name: 'Agustus' },
  { value: '09', name: 'September' },
  { value: '10', name: 'Oktober' },
  { value: '11', name: 'November' },
  { value: '12', name: 'Desember' },
];

/**
 * Returns local date string in YYYY-MM-DD format (avoids UTC drift during early morning Subuh).
 */
export function getLocalTodayStr(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns local time string in HH:mm format.
 */
export function formatLocalTimeHHMM(now: Date = new Date()): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/**
 * Returns month name in Indonesian (e.g. '2026-11' -> 'November 2026')
 */
export function formatMonthYear(yearMonth: string): string {
  if (!yearMonth || yearMonth === 'ALL') return 'Sepanjang Waktu (Semua Bulan)';
  const parts = yearMonth.split('-');
  if (parts.length < 2) return yearMonth;
  const year = parts[0];
  const monthVal = parts[1];
  const found = INDONESIAN_MONTHS.find((m) => m.value === monthVal);
  return found ? `${found.name} ${year}` : yearMonth;
}

/**
 * Returns formatted date in Indonesian (e.g. '2026-11-03' -> '3 November 2026')
 */
export function formatIndonesianDate(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length < 3) return dateStr;
  const year = parts[0];
  const monthVal = parts[1];
  const day = parseInt(parts[2], 10);
  const found = INDONESIAN_MONTHS.find((m) => m.value === monthVal);
  return found ? `${day} ${found.name} ${year}` : dateStr;
}

/**
 * Get sorted unique YYYY-MM list from attendance records and ensure current month is present
 */
export function getAvailableMonths(absensis: AbsensiRecord[]): string[] {
  const currentYM = getLocalTodayStr().slice(0, 7);
  const set = new Set<string>();
  set.add(currentYM);

  absensis.forEach((a) => {
    if (a.tanggal && a.tanggal.length >= 7) {
      set.add(a.tanggal.slice(0, 7));
    }
  });

  return Array.from(set).sort().reverse();
}

/**
 * Convert 'HH:mm' into minutes since midnight.
 */
export function parseMinutesFromHHMM(hhmm: string): number {
  const [hStr, mStr] = (hhmm || '00:00').split(':');
  const h = Math.max(0, Math.min(23, parseInt(hStr || '0', 10) || 0));
  const m = Math.max(0, Math.min(59, parseInt(mStr || '0', 10) || 0));
  return h * 60 + m;
}

/**
 * Resolve effective schedule window for a session (falling back to DEFAULT_JADWAL_ABSEN).
 */
export function getSessionSchedule(
  sesi: SesiAbsen,
  customJadwal?: JadwalAbsenConfig
): JadwalSesiWindow {
  const custom = customJadwal?.[sesi];
  if (custom && custom.mulai && custom.selesai) {
    return custom;
  }
  return DEFAULT_JADWAL_ABSEN[sesi];
}

export interface SessionTimeValidation {
  allowed: boolean;
  reason: 'OK' | 'WRONG_DATE' | 'BEFORE_START' | 'AFTER_END';
  message: string;
  mulai: string;
  selesai: string;
  scheduleLabel: string;
  currentTimeStr: string;
  todayStr: string;
}

/**
 * Strictly validates whether attendance is currently permitted for the given session and date.
 */
export function checkSessionTimeWindow(
  sesi: SesiAbsen,
  targetDate: string,
  customJadwal?: JadwalAbsenConfig,
  now: Date = new Date()
): SessionTimeValidation {
  const todayStr = getLocalTodayStr(now);
  const currentTimeStr = formatLocalTimeHHMM(now);
  const sesiInfo = SESI_ABSEN_CONFIG[sesi];
  const { mulai, selesai } = getSessionSchedule(sesi, customJadwal);
  const scheduleLabel = `${mulai} - ${selesai} WIB`;

  if (targetDate !== todayStr) {
    return {
      allowed: false,
      reason: 'WRONG_DATE',
      message: `Presensi tidak dapat dilakukan di luar tanggal hari ini (${formatIndonesianDate(todayStr)}). Tanggal dipilih: ${formatIndonesianDate(targetDate)}.`,
      mulai,
      selesai,
      scheduleLabel,
      currentTimeStr,
      todayStr,
    };
  }

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = parseMinutesFromHHMM(mulai);
  const endMinutes = parseMinutesFromHHMM(selesai);

  const isWithinWindow =
    startMinutes <= endMinutes
      ? nowMinutes >= startMinutes && nowMinutes <= endMinutes
      : nowMinutes >= startMinutes || nowMinutes <= endMinutes;

  if (!isWithinWindow) {
    const isBefore = startMinutes <= endMinutes && nowMinutes < startMinutes;
    return {
      allowed: false,
      reason: isBefore ? 'BEFORE_START' : 'AFTER_END',
      message: isBefore
        ? `Belum masuk waktu ${sesiInfo.nama}! Jadwal absen dibuka pukul ${scheduleLabel} (sekarang pukul ${currentTimeStr} WIB).`
        : `Waktu ${sesiInfo.nama} telah berakhir! Jadwal absen hanya pukul ${scheduleLabel} (sekarang pukul ${currentTimeStr} WIB).`,
      mulai,
      selesai,
      scheduleLabel,
      currentTimeStr,
      todayStr,
    };
  }

  return {
    allowed: true,
    reason: 'OK',
    message: `Waktu ${sesiInfo.nama} sedang dibuka (${scheduleLabel}).`,
    mulai,
    selesai,
    scheduleLabel,
    currentTimeStr,
    todayStr,
  };
}

/**
 * Returns the currently active (open) session if inside any schedule window, or null if none is open.
 */
export function getActiveSesiNow(
  customJadwal?: JadwalAbsenConfig,
  now: Date = new Date()
): SesiAbsen | null {
  const todayStr = getLocalTodayStr(now);
  for (const sKey of ALL_SESI_ABSEN) {
    if (checkSessionTimeWindow(sKey, todayStr, customJadwal, now).allowed) {
      return sKey;
    }
  }
  return null;
}

/**
 * Returns the next session after the given session (wraps sorogan -> tomorrow's subuh).
 */
export function getNextSessionAfter(
  currentSesi: SesiAbsen,
  customJadwal?: JadwalAbsenConfig
): {
  sesi: SesiAbsen;
  nama: string;
  labelLengkap: string;
  scheduleLabel: string;
  isTomorrow: boolean;
} {
  const idx = ALL_SESI_ABSEN.indexOf(currentSesi);
  const isLast = idx === -1 || idx === ALL_SESI_ABSEN.length - 1;
  const nextSesi: SesiAbsen = isLast ? ALL_SESI_ABSEN[0] : ALL_SESI_ABSEN[idx + 1];
  const info = SESI_ABSEN_CONFIG[nextSesi];
  const sched = getSessionSchedule(nextSesi, customJadwal);
  return {
    sesi: nextSesi,
    nama: info.nama,
    labelLengkap: info.labelLengkap,
    scheduleLabel: `${sched.mulai} - ${sched.selesai} WIB`,
    isTomorrow: isLast,
  };
}

/**
 * Returns the next upcoming session based on current local time.
 */
export function getUpcomingSessionNow(
  customJadwal?: JadwalAbsenConfig,
  now: Date = new Date()
): {
  sesi: SesiAbsen;
  nama: string;
  labelLengkap: string;
  scheduleLabel: string;
  isTomorrow: boolean;
} {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  for (const sKey of ALL_SESI_ABSEN) {
    const sched = getSessionSchedule(sKey, customJadwal);
    const startMinutes = parseMinutesFromHHMM(sched.mulai);
    if (nowMinutes < startMinutes) {
      const info = SESI_ABSEN_CONFIG[sKey];
      return {
        sesi: sKey,
        nama: info.nama,
        labelLengkap: info.labelLengkap,
        scheduleLabel: `${sched.mulai} - ${sched.selesai} WIB`,
        isTomorrow: false,
      };
    }
  }
  const firstSesi = ALL_SESI_ABSEN[0];
  const info = SESI_ABSEN_CONFIG[firstSesi];
  const sched = getSessionSchedule(firstSesi, customJadwal);
  return {
    sesi: firstSesi,
    nama: info.nama,
    labelLengkap: info.labelLengkap,
    scheduleLabel: `${sched.mulai} - ${sched.selesai} WIB`,
    isTomorrow: true,
  };
}

/**
 * Returns the currently active session if inside any window, or the nearest relevant session.
 */
export function getDefaultSesiNow(
  customJadwal?: JadwalAbsenConfig,
  now: Date = new Date()
): SesiAbsen {
  const active = getActiveSesiNow(customJadwal, now);
  if (active) return active;
  const hour = now.getHours();
  if (hour >= 3 && hour < 7) return 'subuh';
  if (hour >= 7 && hour < 16) return 'madrasah';
  return 'sorogan';
}
