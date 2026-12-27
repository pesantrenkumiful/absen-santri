import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Santri,
  AbsensiRecord,
  Guru,
  SesiAbsen,
  SESI_ABSEN_CONFIG,
  ALL_SESI_ABSEN,
  JadwalAbsenConfig,
} from '../types';
import { playScanSound } from '../utils/sound';
import {
  getDefaultSesiNow,
  getActiveSesiNow,
  getNextSessionAfter,
  getUpcomingSessionNow,
  getLocalTodayStr,
  formatIndonesianDate,
  checkSessionTimeWindow,
  getSessionSchedule,
} from '../utils/dateHelper';

interface QrAttendanceScannerProps {
  currentGuru: Guru;
  santris: Santri[];
  absensis: AbsensiRecord[];
  jadwalAbsen?: JadwalAbsenConfig;
  onRecordAttendance: (
    santriId: number,
    tanggal: string,
    status: 'H' | 'S' | 'I' | 'A',
    sesi?: SesiAbsen
  ) => void;
  onShowToast: (msg: string, type: 'info' | 'success' | 'error' | 'warning') => void;
  onClose?: () => void;
}

interface ScanHistoryItem {
  id: string;
  santriId: number;
  nama: string;
  nis: string;
  kelas: string;
  sesi: SesiAbsen;
  time: string;
  status: 'SUCCESS' | 'DUPLICATE' | 'ERROR';
  message: string;
}

export const QrAttendanceScanner: React.FC<QrAttendanceScannerProps> = ({
  currentGuru,
  santris,
  absensis,
  jadwalAbsen,
  onRecordAttendance,
  onShowToast,
  onClose,
}) => {
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const todayStr = getLocalTodayStr(nowTick);
  const scanDate = todayStr; // Strictly locked to today — cannot backdate/future-date attendance
  const [selectedSesi, setSelectedSesi] = useState<SesiAbsen>(() => getDefaultSesiNow(jadwalAbsen));
  const [filterClass, setFilterClass] = useState<string>(
    currentGuru.assignedClasses && currentGuru.assignedClasses.length > 0
      ? currentGuru.assignedClasses[0]
      : 'ALL'
  );

  // Live clock tick every 10 seconds to update session time-window status automatically
  useEffect(() => {
    const timer = setInterval(() => {
      setNowTick(new Date());
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  // Automatically jump to the currently active session when schedule loads from Firestore
  useEffect(() => {
    const active = getActiveSesiNow(jadwalAbsen, new Date());
    if (active) {
      setSelectedSesi(active);
    }
  }, [jadwalAbsen]);

  const activeSesiNow = getActiveSesiNow(jadwalAbsen, nowTick);
  const upcomingSesiInfo = getUpcomingSessionNow(jadwalAbsen, nowTick);
  const timeValidation = checkSessionTimeWindow(selectedSesi, scanDate, jadwalAbsen, nowTick);

  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [isStartingCamera, setIsStartingCamera] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [availableCameras, setAvailableCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('MAIN_REAR');

  const [scanHistory, setScanHistory] = useState<ScanHistoryItem[]>([]);
  const [lastScannedResult, setLastScannedResult] = useState<{
    santri?: Santri;
    status: 'SUCCESS' | 'DUPLICATE' | 'ERROR';
    message: string;
    existingRecord?: AbsensiRecord;
    timestamp: string;
  } | null>(null);

  // Manual input simulation fallback for testing or blocked camera
  const [manualInput, setManualInput] = useState<string>('');

  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const isCooldownRef = useRef<boolean>(false);
  const recentlyRecordedKeysRef = useRef<Set<string>>(new Set());
  const scannerContainerId = 'qr-reader-viewport';

  // Keep latest reactive values in ref so live Html5Qrcode camera callback never uses stale closures
  const latestRef = useRef({
    santris,
    absensis,
    selectedSesi,
    scanDate,
    jadwalAbsen,
  });
  latestRef.current = {
    santris,
    absensis,
    selectedSesi,
    scanDate,
    jadwalAbsen,
  };

  // Automatically stop live camera if session becomes locked (outside scheduled time window)
  useEffect(() => {
    if (!timeValidation.allowed && isScanning) {
      stopCameraScanner();
    }
  }, [timeValidation.allowed, isScanning]);

  // Available classes for filtering
  const availableClasses = currentGuru.assignedClasses && currentGuru.assignedClasses.length > 0
    ? currentGuru.assignedClasses
    : Array.from(new Set(santris.map((s) => s.kelas)));

  // Pick the primary rear ("kamera utama") camera when multiple lenses exist
  const pickMainRearCamera = (cameras: { id: string; label: string }[]) => {
    let bestCam: { id: string; label: string } | null = null;
    let bestScore = 0;

    for (const cam of cameras) {
      const label = (cam.label || '').toLowerCase();
      let score = 0;

      if (
        label.includes('back') ||
        label.includes('rear') ||
        label.includes('belakang') ||
        label.includes('environment')
      ) {
        score += 100;
      }
      if (
        label.includes('camera2 0') ||
        label.includes('camera 0') ||
        label.includes('main') ||
        label.includes('utama') ||
        label.includes('primary')
      ) {
        score += 25;
      }
      if (
        label.includes('front') ||
        label.includes('depan') ||
        label.includes('user') ||
        label.includes('selfie') ||
        label.includes('facetime')
      ) {
        score -= 120;
      }
      if (
        label.includes('ultra') ||
        label.includes('macro') ||
        label.includes('tele') ||
        label.includes('depth') ||
        label.includes('ir ') ||
        label.includes('virtual') ||
        label.includes('0.5')
      ) {
        score -= 40;
      }

      if (score > bestScore) {
        bestScore = score;
        bestCam = cam;
      }
    }

    return bestCam;
  };

  // Softly refresh available video input devices without triggering premature permission errors
  const refreshCameraList = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices
        .filter((d) => d.kind === 'videoinput' && d.deviceId)
        .map((d, idx) => ({
          id: d.deviceId,
          label: d.label || `Kamera ${idx + 1}`,
        }));
      if (videoInputs.length > 0) {
        setAvailableCameras(videoInputs);
      }
    } catch {
      // Ignore silent enumeration errors until user activates camera
    }
  };

  useEffect(() => {
    refreshCameraList();
    return () => {
      stopCameraScanner();
    };
  }, []);

  const stopCameraScanner = async () => {
    if (html5QrCodeRef.current) {
      try {
        if (html5QrCodeRef.current.isScanning) {
          await html5QrCodeRef.current.stop();
        }
        await html5QrCodeRef.current.clear();
      } catch (err) {
        console.warn('Error stopping scanner:', err);
      } finally {
        html5QrCodeRef.current = null;
        setIsScanning(false);
        setIsStartingCamera(false);
      }
    }
  };

  const startCameraScanner = async (cameraIdOverride?: string) => {
    const liveCheck = checkSessionTimeWindow(
      latestRef.current.selectedSesi,
      latestRef.current.scanDate,
      latestRef.current.jadwalAbsen,
      new Date()
    );
    if (!liveCheck.allowed) {
      playScanSound('error');
      onShowToast(`🚫 Kamera terkunci: ${liveCheck.message}`, 'error');
      return;
    }

    setCameraError(null);
    const targetCam = cameraIdOverride !== undefined ? cameraIdOverride : selectedCameraId;

    try {
      await stopCameraScanner();
      setIsStartingCamera(true);

      // Give React one frame to reveal the scanner viewport container before Html5Qrcode measures it
      await new Promise((resolve) => requestAnimationFrame(resolve));

      const html5QrCode = new Html5Qrcode(scannerContainerId);
      html5QrCodeRef.current = html5QrCode;

      const config = {
        fps: 10,
        qrbox: { width: 250, height: 250 },
        aspectRatio: 1.0,
      };

      const onDecoded = (decodedText: string) => {
        handleDecodedQr(decodedText);
      };

      const tryStart = async (cameraIdOrConfig: string | MediaTrackConstraints) => {
        await html5QrCode.start(cameraIdOrConfig, config, onDecoded, () => {});
      };

      if (targetCam && targetCam !== 'MAIN_REAR') {
        try {
          await tryStart({ deviceId: { exact: targetCam } });
        } catch {
          await tryStart({ facingMode: 'environment' });
        }
      } else {
        // Default: Strictly prioritize the primary rear camera ("kamera utama")
        let started = false;

        try {
          await tryStart({ facingMode: { exact: 'environment' } });
          started = true;
        } catch (exactErr: any) {
          console.warn('Exact main rear camera constraint unavailable, checking camera list:', exactErr?.message);
        }

        if (!started) {
          try {
            const cameras = await Html5Qrcode.getCameras();
            if (cameras && cameras.length > 0) {
              setAvailableCameras(cameras);
              const mainRear = pickMainRearCamera(cameras);
              if (mainRear) {
                await tryStart(mainRear.id);
                started = true;
              }
            }
          } catch (enumErr: any) {
            console.warn('Camera enumeration fallback notice:', enumErr?.message);
          }
        }

        if (!started) {
          try {
            await tryStart({ facingMode: 'environment' });
            started = true;
          } catch (envErr: any) {
            console.warn('Ideal rear camera fallback notice, trying default camera:', envErr?.message);
          }
        }

        if (!started) {
          await tryStart({ facingMode: 'user' });
        }
      }

      setIsScanning(true);
      setIsStartingCamera(false);
      // Populate labeled camera list after permission has been granted
      refreshCameraList();
    } catch (err: any) {
      console.warn('Camera scanner initialization notice:', err?.message || err);
      setIsScanning(false);
      setIsStartingCamera(false);
      setCameraError(
        'Kamera utama tidak dapat diakses atau izin kamera belum diberikan. Anda tetap dapat menggunakan Input NIS Manual di bawah.'
      );
    }
  };

  // Process decoded QR payload with strict TIME WINDOW + "HANYA 1 KALI PER SESI" + OPAQUE RANDOM TOKEN rules
  const handleDecodedQr = (rawText: string, allowManualNis = false) => {
    if (isCooldownRef.current) return;
    isCooldownRef.current = true;
    setTimeout(() => {
      isCooldownRef.current = false;
    }, 1800); // Cooldown to avoid rapid repeated triggers of the same QR

    const {
      santris: currentSantris,
      absensis: currentAbsensis,
      selectedSesi: currentSesi,
      scanDate: currentDate,
      jadwalAbsen: currentJadwal,
    } = latestRef.current;

    const nowDateObj = new Date();
    const nowTime = nowDateObj.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    // ========================================================
    // CRITICAL REQUIREMENT 1: HANYA BISA ABSEN PADA WAKTUNYA
    // ========================================================
    const liveTimeCheck = checkSessionTimeWindow(currentSesi, currentDate, currentJadwal, nowDateObj);
    if (!liveTimeCheck.allowed) {
      playScanSound('error');
      const errItem: ScanHistoryItem = {
        id: `${Date.now()}`,
        santriId: 0,
        nama: 'Di Luar Jadwal Absen',
        nis: '-',
        kelas: SESI_ABSEN_CONFIG[currentSesi].nama,
        sesi: currentSesi,
        time: nowTime,
        status: 'ERROR',
        message: `Ditolak — Bukan Waktu Absen (${liveTimeCheck.scheduleLabel})`,
      };
      setScanHistory((prev) => [errItem, ...prev.slice(0, 49)]);
      setLastScannedResult({
        status: 'ERROR',
        message: `Presensi DITOLAK! ${liveTimeCheck.message}`,
        timestamp: nowTime,
      });
      onShowToast(`🚫 ${liveTimeCheck.message}`, 'error');
      return;
    }

    let targetSantri: Santri | undefined;
    const clean = rawText.trim();

    if (allowManualNis) {
      // Manual form fallback (requires authenticated Guru/Admin inside portal)
      targetSantri = currentSantris.find(
        (s) => s.qrToken === clean || s.nis.trim() === clean
      );
    } else {
      // Camera / uploaded QR image: strictly accept ONLY opaque random token (no NIS, name, or JSON)
      if (clean.startsWith('SPK_')) {
        targetSantri = currentSantris.find((s) => s.qrToken === clean);
      }
    }

    if (!targetSantri) {
      // Audio error
      playScanSound('error');
      const isLegacyPayload = !allowManualNis && !clean.startsWith('SPK_');
      const errItem: ScanHistoryItem = {
        id: `${Date.now()}`,
        santriId: 0,
        nama: isLegacyPayload ? 'Format QR Lama Ditolak' : 'Tidak Dikenali',
        nis: isLegacyPayload ? 'KODE LAMA' : clean.slice(0, 12),
        kelas: '-',
        sesi: currentSesi,
        time: nowTime,
        status: 'ERROR',
        message: isLegacyPayload
          ? 'Kartu QR lama (berisi NIS/nama) ditolak. Cetak ulang kartu dengan kode acak baru.'
          : 'Kode QR acak tidak terdaftar atau sudah diganti.',
      };
      setScanHistory((prev) => [errItem, ...prev.slice(0, 49)]);
      setLastScannedResult({
        status: 'ERROR',
        message: isLegacyPayload
          ? 'Kartu QR lama yang berisi NIS/nama tidak lagi diterima demi keamanan. Silakan cetak ulang kartu QR dengan kode acak.'
          : 'Kode QR acak tidak cocok dengan data santri aktif atau kartu telah diganti.',
        timestamp: nowTime,
      });
      onShowToast(
        isLegacyPayload
          ? 'Format QR lama ditolak. Gunakan kartu QR kode acak terbaru.'
          : 'Kode QR acak tidak dikenali!',
        'error'
      );
      return;
    }

    // ========================================================
    // CRITICAL REQUIREMENT 2: SUDAH ABSEN TIDAK BISA ABSEN LAGI
    // ========================================================
    const scanKey = `${targetSantri.id}|${currentDate}|${currentSesi}`;
    const existing = currentAbsensis.find(
      (a) =>
        a.santriId === targetSantri!.id &&
        a.tanggal === currentDate &&
        (a.sesi || 'madrasah') === currentSesi
    );

    const sesiInfo = SESI_ABSEN_CONFIG[currentSesi];

    if (existing || recentlyRecordedKeysRef.current.has(scanKey)) {
      // REJECT DUPLICATE SCAN
      playScanSound('duplicate');

      const statusLabel = !existing
        ? 'Hadir'
        : existing.status === 'H'
        ? 'Hadir'
        : existing.status === 'S'
        ? 'Sakit'
        : existing.status === 'I'
        ? 'Izin'
        : 'Alpha';

      const nextSesi = getNextSessionAfter(currentSesi, currentJadwal);
      const nextWindowText = nextSesi.isTomorrow
        ? `besok pada ${nextSesi.nama} (${nextSesi.scheduleLabel})`
        : `${nextSesi.nama} (${nextSesi.scheduleLabel})`;

      const dupMessage = `Presensi DITOLAK! Santri sudah melakukan presensi [${sesiInfo.nama}] hari ini (${formatIndonesianDate(currentDate)}) dengan status: ${statusLabel}. Tidak bisa absen lagi sebelum masuk waktu ${nextWindowText}.`;

      const dupItem: ScanHistoryItem = {
        id: `${Date.now()}`,
        santriId: targetSantri.id,
        nama: targetSantri.nama,
        nis: targetSantri.nis,
        kelas: targetSantri.kelas,
        sesi: currentSesi,
        time: nowTime,
        status: 'DUPLICATE',
        message: `Sudah Absen [${sesiInfo.nama}] - Terkunci sampai ${nextSesi.nama}`,
      };

      setScanHistory((prev) => [dupItem, ...prev.slice(0, 49)]);
      setLastScannedResult({
        santri: targetSantri,
        status: 'DUPLICATE',
        message: dupMessage,
        existingRecord: existing,
        timestamp: nowTime,
      });

      onShowToast(
        `⚠️ Ditolak: ${targetSantri.nama} SUDAH absen [${sesiInfo.nama}]! Baru bisa absen lagi pada ${nextWindowText}.`,
        'warning'
      );
      return;
    }

    // ========================================================
    // FIRST SCAN OF THIS SESSION WITHIN SCHEDULE: SUCCESS RECORD
    // ========================================================
    recentlyRecordedKeysRef.current.add(scanKey);
    playScanSound('success');

    // Record attendance as HADIR for currentSesi
    onRecordAttendance(targetSantri.id, currentDate, 'H', currentSesi);

    const successItem: ScanHistoryItem = {
      id: `${Date.now()}`,
      santriId: targetSantri.id,
      nama: targetSantri.nama,
      nis: targetSantri.nis,
      kelas: targetSantri.kelas,
      sesi: currentSesi,
      time: nowTime,
      status: 'SUCCESS',
      message: `Presensi [${sesiInfo.nama}] Hadir Berhasil Tercatat`,
    };

    setScanHistory((prev) => [successItem, ...prev.slice(0, 49)]);
    setLastScannedResult({
      santri: targetSantri,
      status: 'SUCCESS',
      message: `Presensi Berhasil! Santri ${targetSantri.nama} (${targetSantri.kelas}${targetSantri.kelasKedua ? ` • ${targetSantri.kelasKedua}` : ''}) resmi tercatat Hadir pada ${sesiInfo.labelLengkap}.`,
      timestamp: nowTime,
    });

    onShowToast(`✅ Presensi Sukses: ${targetSantri.nama} Tercatat Hadir [${sesiInfo.nama}]!`, 'success');
  };

  // Image file scan fallback
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const scanner = html5QrCodeRef.current || new Html5Qrcode('qr-reader-temp');
      const result = await scanner.scanFile(file, true);
      handleDecodedQr(result);
    } catch (err: any) {
      playScanSound('error');
      onShowToast('Gagal membaca QR Code dari file gambar. Pastikan gambar jelas.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  // Manual NIS / token input submission fallback
  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    handleDecodedQr(manualInput.trim(), true);
    setManualInput('');
  };

  // Calculate statistics for the selected class/date/session
  const filteredSantrisForStats = filterClass === 'ALL'
    ? santris
    : santris.filter((s) => s.kelas === filterClass || s.kelasKedua === filterClass);

  const totalFiltered = filteredSantrisForStats.length;
  const hadirCount = filteredSantrisForStats.filter((s) => {
    const rec = absensis.find(
      (a) =>
        a.santriId === s.id &&
        a.tanggal === scanDate &&
        (a.sesi || 'madrasah') === selectedSesi
    );
    return rec && rec.status === 'H';
  }).length;
  const belumAbsenCount = Math.max(0, totalFiltered - hadirCount);

  return (
    <div className="space-y-4">
      {/* Hidden container for file scan fallback if needed */}
      <div id="qr-reader-temp" className="hidden"></div>

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white p-5 sm:p-6 rounded-3xl shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 border border-emerald-800/40">
        <div className="flex items-center space-x-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-3xl font-bold shadow-inner shrink-0 text-emerald-300">
            <i className="fa-solid fa-qrcode"></i>
          </div>
          <div>
            <div className="inline-flex items-center space-x-2 bg-emerald-500/20 text-emerald-200 text-[11px] px-3 py-0.5 rounded-full border border-emerald-400/30 font-semibold uppercase tracking-wider mb-1">
              <i className="fa-solid fa-camera"></i>
              <span>Live QR Scanner Presensi</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white">Pemindai Kartu Santri</h2>
            <p className="text-xs text-emerald-100/80 flex items-center gap-2 mt-0.5 flex-wrap">
              <span>Pengampu: <strong>{currentGuru.nama}</strong></span>
              <span>&bull;</span>
              <span className="font-semibold text-amber-300">
                <i className="fa-solid fa-shield-halved mr-1"></i>Scan Dibatasi 1 Kali per Sesi
              </span>
            </p>
          </div>
        </div>

        {onClose && (
          <button
            onClick={onClose}
            type="button"
            className="self-start md:self-auto bg-white/10 hover:bg-white/20 text-white border border-white/20 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
          >
            <i className="fa-solid fa-arrow-left mr-1.5"></i>
            Kembali ke Daftar Presensi
          </button>
        )}
      </div>

      {/* Pilihan 3 Sesi Presensi Harian (Wajib Pilih Sesi & Sesuai Jam Jadwal) */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center text-xs font-bold">
              <i className="fa-solid fa-clock"></i>
            </span>
            <div>
              <h3 className="font-bold text-slate-800 text-xs sm:text-sm">
                Pilih Sesi Presensi Aktif:
              </h3>
              <p className="text-[11px] text-slate-500">
                Absen hanya dibuka sesuai jam jadwal &amp; maksimal 1x per sesi per hari
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
            <span className="bg-slate-100 text-slate-700 font-mono font-bold px-2.5 py-1 rounded-lg border border-slate-200">
              <i className="fa-regular fa-clock mr-1 text-emerald-700"></i>
              {timeValidation.currentTimeStr} WIB
            </span>
            <span
              className={`font-bold px-2.5 py-1 rounded-lg border text-[11px] ${
                timeValidation.allowed
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {timeValidation.allowed ? '● Waktu Absen Dibuka' : '🔒 Di Luar Waktu Absen'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {ALL_SESI_ABSEN.map((sesiKey) => {
            const cfg = SESI_ABSEN_CONFIG[sesiKey];
            const sched = getSessionSchedule(sesiKey, jadwalAbsen);
            const sesiCheck = checkSessionTimeWindow(sesiKey, scanDate, jadwalAbsen, nowTick);
            const isSelected = selectedSesi === sesiKey;
            return (
              <button
                key={sesiKey}
                type="button"
                onClick={() => setSelectedSesi(sesiKey)}
                className={`p-3 rounded-xl border text-left transition flex items-center justify-between cursor-pointer ${
                  isSelected
                    ? `${cfg.activeBg} border-transparent shadow-md ring-2 ring-emerald-500/30`
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <div className="flex items-center space-x-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm shrink-0 ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-white text-slate-700 shadow-xs'
                    }`}
                  >
                    <i className={cfg.icon}></i>
                  </div>
                  <div className="min-w-0">
                    <p className={`text-xs font-bold truncate ${isSelected ? 'text-white' : 'text-slate-800'}`}>
                      {cfg.labelLengkap}
                    </p>
                    <p className={`text-[10px] truncate ${isSelected ? 'text-emerald-100' : 'text-slate-500'}`}>
                      {sched.mulai} - {sched.selesai} WIB
                    </p>
                  </div>
                </div>
                <span
                  className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider shrink-0 ml-1 ${
                    sesiCheck.allowed
                      ? isSelected
                        ? 'bg-white/25 text-white'
                        : 'bg-emerald-100 text-emerald-800'
                      : isSelected
                      ? 'bg-black/25 text-white/90'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {sesiCheck.allowed ? 'Dibuka' : 'Terkunci'}
                </span>
              </button>
            );
          })}
        </div>

        {!timeValidation.allowed && (
          <div className="bg-rose-50 border border-rose-300 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-rose-900">
            <div className="flex items-start gap-2.5">
              <i className="fa-solid fa-lock text-rose-600 text-sm mt-0.5 shrink-0"></i>
              <div>
                <p className="font-bold text-rose-900">Pemindai Presensi Terkunci — Bukan Waktu Absen</p>
                <p className="text-[11px] text-rose-800 mt-0.5 leading-relaxed">
                  {timeValidation.message}{' '}
                  {activeSesiNow
                    ? `Sesi yang sedang dibuka saat ini: ${SESI_ABSEN_CONFIG[activeSesiNow].labelLengkap}.`
                    : `Jadwal berikutnya: ${upcomingSesiInfo.isTomorrow ? 'Besok, ' : ''}${upcomingSesiInfo.nama} (${upcomingSesiInfo.scheduleLabel}).`}
                </p>
              </div>
            </div>
            {activeSesiNow && activeSesiNow !== selectedSesi && (
              <button
                type="button"
                onClick={() => setSelectedSesi(activeSesiNow)}
                className="self-start sm:self-center shrink-0 bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg transition cursor-pointer"
              >
                Pindah ke {SESI_ABSEN_CONFIG[activeSesiNow].nama}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Control Bar: Locked Today Date & Class Selector & Camera Controls */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Tanggal Presensi (Otomatis Hari Ini):</label>
            <div className="bg-slate-100 border border-slate-200 rounded-xl px-3 py-1.5 font-bold text-slate-700 flex items-center gap-1.5 select-none">
              <i className="fa-solid fa-calendar-check text-emerald-700"></i>
              <span>{formatIndonesianDate(scanDate)}</span>
              <span className="text-[10px] font-semibold bg-white border border-slate-200 text-slate-500 px-1.5 py-0.5 rounded-md ml-1">
                Terkunci Hari Ini
              </span>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Filter Pantauan Kelas:</label>
            <select
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 font-semibold text-slate-800 cursor-pointer focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            >
              <option value="ALL">Semua Kelas Santri</option>
              {availableClasses.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {availableCameras.length > 1 && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Pilih Kamera:</label>
              <select
                value={selectedCameraId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedCameraId(val);
                  if (isScanning) {
                    startCameraScanner(val);
                  }
                }}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 font-medium text-slate-800 cursor-pointer focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              >
                <option value="MAIN_REAR">Kamera Utama (Belakang - Otomatis)</option>
                {availableCameras.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.label || `Kamera ${cam.id.slice(0, 5)}...`}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Camera Start / Stop Toggle */}
        <div className="flex items-center space-x-2">
          {!isScanning ? (
            <button
              onClick={() => startCameraScanner()}
              type="button"
              disabled={!timeValidation.allowed || isStartingCamera}
              className={`font-bold px-4 py-2 rounded-xl transition flex items-center space-x-2 shadow-sm ${
                timeValidation.allowed && !isStartingCamera
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              <i
                className={`fa-solid ${
                  !timeValidation.allowed
                    ? 'fa-lock'
                    : isStartingCamera
                    ? 'fa-spinner animate-spin'
                    : 'fa-video'
                }`}
              ></i>
              <span>
                {!timeValidation.allowed
                  ? 'Kamera Terkunci'
                  : isStartingCamera
                  ? 'Membuka Kamera Utama...'
                  : 'Nyalakan Kamera Utama'}
              </span>
            </button>
          ) : (
            <button
              onClick={stopCameraScanner}
              type="button"
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-4 py-2 rounded-xl transition flex items-center space-x-2 shadow-sm cursor-pointer"
            >
              <i className="fa-solid fa-video-slash"></i>
              <span>Matikan Kamera</span>
            </button>
          )}

          {/* Upload QR Image File Fallback */}
          <label
            className={`font-semibold px-3 py-2 rounded-xl transition flex items-center space-x-1.5 border ${
              timeValidation.allowed
                ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200 cursor-pointer'
                : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
            }`}
          >
            <i className="fa-solid fa-file-image text-emerald-700"></i>
            <span>Upload Foto QR</span>
            <input
              type="file"
              accept="image/*"
              disabled={!timeValidation.allowed}
              className="hidden"
              onChange={handleFileUpload}
            />
          </label>
        </div>
      </div>

      {/* Main Grid: Scanner Left + Live Status & History Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Camera Viewport & Manual Input (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-slate-900 rounded-3xl p-4 shadow-xl border border-slate-800 text-white flex flex-col items-center justify-center relative overflow-hidden min-h-[360px]">
            {/* Viewport for html5-qrcode */}
            <div
              id={scannerContainerId}
              className={`w-full max-w-[320px] rounded-2xl overflow-hidden bg-black aspect-square relative ${
                !isScanning && !isStartingCamera ? 'hidden' : 'block'
              }`}
            />

            {!isScanning && !isStartingCamera && (
              <div className="py-12 px-4 text-center space-y-3 z-10">
                <div
                  className={`w-20 h-20 mx-auto rounded-3xl border flex items-center justify-center text-4xl shadow-inner ${
                    timeValidation.allowed
                      ? 'bg-slate-800/90 border-slate-700 text-emerald-400'
                      : 'bg-rose-950/70 border-rose-700/60 text-rose-400'
                  }`}
                >
                  <i className={`fa-solid ${timeValidation.allowed ? 'fa-camera' : 'fa-clock'}`}></i>
                </div>
                <h4 className="font-bold text-base text-slate-100">
                  {timeValidation.allowed ? 'Kamera Utama Siap Digunakan' : 'Presensi Belum / Sudah Ditutup'}
                </h4>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  {timeValidation.allowed
                    ? 'Klik tombol di bawah untuk menyalakan kamera utama (belakang) dan arahkan kartu QR santri ke dalam kotak.'
                    : timeValidation.message}
                </p>
                <button
                  onClick={() => startCameraScanner()}
                  type="button"
                  disabled={!timeValidation.allowed}
                  className={`text-xs font-bold px-5 py-2.5 rounded-xl transition shadow inline-flex items-center space-x-2 ${
                    timeValidation.allowed
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                      : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <i className={`fa-solid ${timeValidation.allowed ? 'fa-play' : 'fa-lock'}`}></i>
                  <span>{timeValidation.allowed ? 'Aktifkan Kamera Utama' : 'Di Luar Waktu Absen'}</span>
                </button>
              </div>
            )}

            {cameraError && (
              <div className="mt-3 bg-rose-950/80 border border-rose-500/50 p-3 rounded-xl text-rose-200 text-xs text-center w-full z-10">
                <i className="fa-solid fa-triangle-exclamation mr-1.5 text-rose-400"></i>
                {cameraError}
              </div>
            )}

            {isScanning && (
              <div className="mt-3 text-[11px] text-emerald-300 font-medium flex items-center space-x-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                <span>
                  {selectedCameraId === 'MAIN_REAR'
                    ? 'Kamera Utama Aktif: Arahkan QR Code Kartu Santri ke Kotak'
                    : 'Kamera Aktif: Arahkan QR Code Kartu Santri ke Kotak'}
                </span>
              </div>
            )}
          </div>

          {/* Quick Manual NIS / Name Input Simulation */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <i className="fa-solid fa-keyboard text-emerald-700"></i>
                <span>Input Cepat / Simulasi Scan Barcode</span>
              </span>
              <span className="text-[10px] text-slate-400">
                {timeValidation.allowed ? 'Alternatif jika kamera terhalang' : 'Terkunci di luar jadwal'}
              </span>
            </div>
            <form onSubmit={handleManualSubmit} className="flex gap-2">
              <input
                type="text"
                disabled={!timeValidation.allowed}
                placeholder={
                  timeValidation.allowed
                    ? 'Ketik NIS Santri (misal: 202401) lalu Enter...'
                    : `Absen hanya dibuka pukul ${timeValidation.scheduleLabel}`
                }
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                className="flex-grow bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                disabled={!timeValidation.allowed}
                className={`text-xs font-bold px-4 py-2 rounded-xl transition shadow-xs flex items-center space-x-1 ${
                  timeValidation.allowed
                    ? 'bg-emerald-800 hover:bg-emerald-900 text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <i className={`fa-solid ${timeValidation.allowed ? 'fa-arrow-turn-down-left' : 'fa-lock'}`}></i>
                <span>Scan</span>
              </button>
            </form>
          </div>

          {/* Quick Stats Widget */}
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
              <span className="text-[10px] text-slate-400 block font-semibold">Total Siswa</span>
              <span className="text-lg font-black text-slate-800">{totalFiltered}</span>
            </div>
            <div className="bg-emerald-50 p-3 rounded-2xl border border-emerald-200 shadow-xs">
              <span className="text-[10px] text-emerald-700 block font-bold">Tercatat Hadir</span>
              <span className="text-lg font-black text-emerald-800">{hadirCount}</span>
            </div>
            <div className="bg-amber-50 p-3 rounded-2xl border border-amber-200 shadow-xs">
              <span className="text-[10px] text-amber-700 block font-bold">Belum Absen</span>
              <span className="text-lg font-black text-amber-800">{belumAbsenCount}</span>
            </div>
          </div>
        </div>

        {/* Right Column: Scan Feedback Banner & History Log (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Active Result Banner (Prominent Alert for Success vs Duplicate) */}
          {lastScannedResult ? (
            <div
              className={`p-5 rounded-3xl border-2 shadow-md transition-all ${
                lastScannedResult.status === 'SUCCESS'
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                  : lastScannedResult.status === 'DUPLICATE'
                  ? 'bg-amber-50 border-amber-500 text-amber-950'
                  : 'bg-rose-50 border-rose-400 text-rose-950'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start space-x-3.5">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0 shadow-xs ${
                      lastScannedResult.status === 'SUCCESS'
                        ? 'bg-emerald-600 text-white'
                        : lastScannedResult.status === 'DUPLICATE'
                        ? 'bg-amber-500 text-white'
                        : 'bg-rose-600 text-white'
                    }`}
                  >
                    <i
                      className={`fa-solid ${
                        lastScannedResult.status === 'SUCCESS'
                          ? 'fa-circle-check'
                          : lastScannedResult.status === 'DUPLICATE'
                          ? 'fa-hand'
                          : 'fa-circle-xmark'
                      }`}
                    ></i>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                          lastScannedResult.status === 'SUCCESS'
                            ? 'bg-emerald-200 text-emerald-900 border border-emerald-300'
                            : lastScannedResult.status === 'DUPLICATE'
                            ? 'bg-amber-200 text-amber-950 border border-amber-400'
                            : 'bg-rose-200 text-rose-900 border border-rose-300'
                        }`}
                      >
                        {lastScannedResult.status === 'SUCCESS'
                          ? 'PRESENSI BERHASIL'
                          : lastScannedResult.status === 'DUPLICATE'
                          ? '⚠️ DITOLAK: SUDAH ABSEN (HANYA 1 KALI)'
                          : 'GAGAL / TIDAK COCOK'}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        Pukul {lastScannedResult.timestamp}
                      </span>
                    </div>

                    {lastScannedResult.santri && (
                      <div className="mt-1.5">
                        <h3 className="text-base sm:text-lg font-black tracking-tight">
                          {lastScannedResult.santri.nama}
                        </h3>
                        <p className="text-xs font-semibold opacity-85">
                          NIS: <span className="font-mono">{lastScannedResult.santri.nis}</span> &bull; Kelas: {lastScannedResult.santri.kelas} &bull; Wali: {lastScannedResult.santri.wali}
                        </p>
                      </div>
                    )}

                    <p className="mt-2 text-xs font-medium leading-relaxed">
                      {lastScannedResult.message}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setLastScannedResult(null)}
                  type="button"
                  className="text-slate-400 hover:text-slate-600 p-1"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white p-5 rounded-3xl border border-dashed border-slate-300 text-center text-slate-400 space-y-1">
              <i className="fa-solid fa-barcode text-2xl text-slate-300"></i>
              <p className="text-xs font-semibold text-slate-600">Menunggu Pemindaian QR Santri...</p>
              <p className="text-[11px] text-slate-400">
                Pindai kartu presensi santri melalui kamera atau masukkan NIS secara manual di kolom sebelah kiri.
              </p>
            </div>
          )}

          {/* Session Scan Feed / Activity History */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <i className="fa-solid fa-clock-rotate-left text-emerald-700"></i>
                <h4 className="font-bold text-sm text-slate-800">Riwayat Scan Sesi Ini</h4>
              </div>
              <div className="flex items-center space-x-2">
                <span className="text-[11px] text-slate-500 font-medium">
                  {scanHistory.length} Kali Scan
                </span>
                {scanHistory.length > 0 && (
                  <button
                    onClick={() => setScanHistory([])}
                    type="button"
                    className="text-[10px] text-slate-400 hover:text-rose-600 font-semibold cursor-pointer"
                  >
                    Bersihkan Riwayat
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-y-auto max-h-[380px] space-y-2 pr-1 text-xs">
              {scanHistory.length === 0 ? (
                <div className="text-center py-10 text-slate-400">
                  <i className="fa-solid fa-inbox text-3xl mb-2 text-slate-300"></i>
                  <p>Belum ada riwayat pemindaian pada sesi ini.</p>
                </div>
              ) : (
                scanHistory.map((item) => (
                  <div
                    key={item.id}
                    className={`p-3 rounded-2xl border flex items-center justify-between gap-3 transition ${
                      item.status === 'SUCCESS'
                        ? 'bg-emerald-50/60 border-emerald-200'
                        : item.status === 'DUPLICATE'
                        ? 'bg-amber-50/70 border-amber-300'
                        : 'bg-rose-50/70 border-rose-200'
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 ${
                          item.status === 'SUCCESS'
                            ? 'bg-emerald-600 text-white'
                            : item.status === 'DUPLICATE'
                            ? 'bg-amber-500 text-white'
                            : 'bg-rose-600 text-white'
                        }`}
                      >
                        <i
                          className={`fa-solid ${
                            item.status === 'SUCCESS'
                              ? 'fa-check'
                              : item.status === 'DUPLICATE'
                              ? 'fa-ban'
                              : 'fa-xmark'
                          }`}
                        ></i>
                      </div>
                      <div>
                        <div className="font-bold text-slate-800">{item.nama}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          NIS: {item.nis} &bull; {item.kelas}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full block ${
                          item.status === 'SUCCESS'
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.status === 'DUPLICATE'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {item.message}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 mt-0.5 block">
                        {item.time}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
