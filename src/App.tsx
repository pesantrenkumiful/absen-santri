import { useState, useEffect, useRef } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { where, limit } from 'firebase/firestore';
import {
  LandingCMS,
  Santri,
  Guru,
  GuruDirectoryEntry,
  AbsensiRecord,
  PelanggaranRecord,
  ChatMessage,
  RoleType,
  ActiveUser,
  UserProfile,
  SesiAbsen,
  AdminTab,
  GuruTab,
  WaliTab,
} from './types';
import {
  defaultLandingCMS,
  initialSantri,
  initialGuru,
  initialAbsensi,
  initialPelanggaran,
  initialMessages,
} from './data/initialData';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { LandingView } from './components/LandingView';
import { AdminView } from './components/AdminView';
import { GuruView } from './components/GuruView';
import { WaliView } from './components/WaliView';
import { LoginModal } from './components/LoginModal';
import { ConfirmModal } from './components/ConfirmModal';
import { ToastContainer, ToastMessage } from './components/Toast';
import {
  auth,
  signOutUser,
  isBootstrapAdminEmail,
  createAuthAccountAsAdmin,
  getUserProfile,
  saveUserProfileToFirestore,
  deleteUserProfileFromFirestore,
  testConnection,
  listenToDocument,
  listenToCollection,
  listenToScopedCollection,
  listenToWaliCollection,
  saveCMSToFirestore,
  saveSantriToFirestore,
  deleteSantriFromFirestore,
  saveGuruToFirestore,
  deleteGuruFromFirestore,
  saveBatchAbsensiToFirestore,
  savePelanggaranToFirestore,
  deletePelanggaranFromFirestore,
  saveMessageToFirestore,
  markMessagesReadInFirestore,
  cleanupLegacyPasswordsInFirestore,
  seedInitialDataAdminOnly,
} from './firebase';
import { checkSessionTimeWindow } from './utils/dateHelper';
import { generateRandomQrToken } from './utils/qrToken';

export default function App() {
  // Public CMS (only non-PII item cached in localStorage for fast boot)
  const [cms, setCms] = useState<LandingCMS>(() => {
    try {
      const stored = localStorage.getItem('sipondok_cms');
      return stored ? JSON.parse(stored) : defaultLandingCMS;
    } catch {
      return defaultLandingCMS;
    }
  });

  // Protected role-scoped state (never cached in localStorage to avoid cross-user leaks)
  const [santris, setSantris] = useState<Santri[]>([]);
  const [gurus, setGurus] = useState<Guru[]>([]);
  const [guruDirectory, setGuruDirectory] = useState<GuruDirectoryEntry[]>([]);
  const [absensis, setAbsensis] = useState<AbsensiRecord[]>([]);
  const [pelanggarans, setPelanggarans] = useState<PelanggaranRecord[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [userProfiles, setUserProfiles] = useState<UserProfile[]>([]);

  // Firebase Authentication & verified role state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<ActiveUser | null>(null);
  const [unassignedUser, setUnassignedUser] = useState<{
    uid: string;
    email: string;
    emailVerified: boolean;
  } | null>(null);
  const [showLandingOverlay, setShowLandingOverlay] = useState(false);

  // Modal dialog states
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [loginRole, setLoginRole] = useState<RoleType>('admin');

  // Active navigation tab per portal (synced with Header hamburger menu)
  const [adminTab, setAdminTab] = useState<AdminTab>('santri');
  const [guruTab, setGuruTab] = useState<GuruTab>('absen');
  const [waliTab, setWaliTab] = useState<WaliTab>('dashboard');

  // Confirm dialog state
  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  // Toast notifications state
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Firebase connection state
  const [isFirebaseConnected, setIsFirebaseConnected] = useState(false);

  // Clear legacy sensitive keys from localStorage once on startup
  useEffect(() => {
    localStorage.removeItem('sipondok_admin_credentials');
    localStorage.removeItem('sipondok_current_user');
    localStorage.removeItem('gemini_api_key');
    localStorage.removeItem('sipondok_santris');
    localStorage.removeItem('sipondok_gurus');
    localStorage.removeItem('sipondok_absensis');
    localStorage.removeItem('sipondok_pelanggarans');
    localStorage.removeItem('sipondok_messages');
  }, []);

  // Sync public CMS to localStorage
  useEffect(() => {
    localStorage.setItem('sipondok_cms', JSON.stringify(cms));
  }, [cms]);

  // Public connection check & real-time CMS listener (keeps single Admin WA synced on every device)
  useEffect(() => {
    const unsubCMS = listenToDocument<LandingCMS>('settings', 'cms', (cloudCms) => {
      if (cloudCms) {
        setCms({ ...defaultLandingCMS, ...cloudCms });
      }
    });

    async function bootPublic() {
      try {
        const connected = await testConnection();
        setIsFirebaseConnected(connected);
      } catch (err) {
        console.warn('Firebase public boot note:', err);
      }
    }

    bootPublic();
    return () => {
      unsubCMS();
    };
  }, []);

  const clearProtectedState = () => {
    setSantris([]);
    setGurus([]);
    setGuruDirectory([]);
    setAbsensis([]);
    setPelanggarans([]);
    setMessages([]);
    setUserProfiles([]);
  };

  // Deduplicate attendance helper
  const normalizeAbsensis = (items: AbsensiRecord[]): AbsensiRecord[] => {
    const sorted = [...items].sort((a, b) => a.id - b.id);
    const uniqueMap = new Map<string, AbsensiRecord>();
    sorted.forEach((rec) => {
      const key = `${rec.santriId}|${rec.tanggal}|${rec.sesi || 'madrasah'}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, rec);
      }
    });
    return Array.from(uniqueMap.values());
  };

  // Gate ALL private data & portal access on Firebase Authentication state
  useEffect(() => {
    let activeUnsubs: (() => void)[] = [];
    let cancelled = false;

    const cleanupListeners = () => {
      activeUnsubs.forEach((fn) => fn());
      activeUnsubs = [];
    };

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      cleanupListeners();
      setFirebaseUser(fbUser);

      if (!fbUser) {
        setCurrentUser(null);
        setUnassignedUser(null);
        setShowLandingOverlay(false);
        clearProtectedState();
        setAuthReady(true);
        return;
      }

      const email = (fbUser.email || '').toLowerCase();
      const emailVerified = Boolean(fbUser.emailVerified);

      try {
        let profile: UserProfile | null = null;
        if (isBootstrapAdminEmail(email, emailVerified)) {
          profile = {
            uid: fbUser.uid,
            email,
            role: 'admin',
            displayName: fbUser.displayName || 'Administrator Utama',
          };
        } else {
          profile = await getUserProfile(fbUser.uid);
        }

        if (cancelled) return;

        const signedInWithGoogle = fbUser.providerData.some((p) => p.providerId === 'google.com');
        if (signedInWithGoogle && profile?.role !== 'admin') {
          clearProtectedState();
          setCurrentUser(null);
          setUnassignedUser(null);
          setShowLandingOverlay(false);
          await signOutUser().catch(() => {});
          showToast(
            'Login Google hanya khusus untuk Admin Pondok. Akun Guru dan Wali Santri menggunakan Email & Kata Sandi dari Admin.',
            'error'
          );
          setAuthReady(true);
          return;
        }

        if (!profile) {
          clearProtectedState();
          setCurrentUser(null);
          setUnassignedUser({ uid: fbUser.uid, email, emailVerified });
          setShowLandingOverlay(false);
          setAuthReady(true);
          return;
        }

        setUnassignedUser(null);
        setShowLandingOverlay(false);

        if (profile.role === 'admin') {
          setCurrentUser({
            uid: fbUser.uid,
            email: profile.email || email,
            role: 'admin',
            name: profile.displayName || 'Administrator Utama',
          });
          setAdminTab('santri');

          activeUnsubs.push(
            listenToCollection<Santri>('santris', (items) => {
              setSantris([...items].sort((a, b) => a.id - b.id));
            }),
            listenToCollection<Guru>('gurus', (items) => {
              setGurus([...items].sort((a, b) => a.id - b.id));
            }),
            listenToCollection<AbsensiRecord>('absensis', (items) => {
              setAbsensis(normalizeAbsensis(items));
            }),
            listenToCollection<PelanggaranRecord>('pelanggarans', (items) => {
              setPelanggarans([...items].sort((a, b) => b.id - a.id));
            }),
            listenToCollection<ChatMessage>('messages', (items) => {
              setMessages([...items].sort((a, b) => a.id - b.id));
            }),
            listenToCollection<UserProfile>('users', (items) => {
              setUserProfiles([...items].sort((a, b) => a.email.localeCompare(b.email)));
            })
          );
        } else if (profile.role === 'guru' && typeof profile.guruId === 'number') {
          const guruId = profile.guruId;
          setCurrentUser({
            uid: fbUser.uid,
            email: profile.email || email,
            role: 'guru',
            id: guruId,
            name: profile.displayName || 'Ustadz / Guru',
          });
          setGuruTab('absen');

          let incomingMsgs: ChatMessage[] = [];
          let sentMsgs: ChatMessage[] = [];
          const mergeGuruMsgs = () => {
            const map = new Map<number, ChatMessage>();
            [...incomingMsgs, ...sentMsgs].forEach((m) => map.set(m.id, m));
            setMessages(Array.from(map.values()).sort((a, b) => a.id - b.id));
          };

          activeUnsubs.push(
            listenToCollection<Santri>('santris', (items) => {
              setSantris([...items].sort((a, b) => a.id - b.id));
            }),
            listenToScopedCollection<Guru>(
              'gurus',
              [where('id', '==', guruId), limit(1)],
              (items) => {
                setGurus(items);
              }
            ),
            listenToCollection<AbsensiRecord>('absensis', (items) => {
              setAbsensis(normalizeAbsensis(items));
            }),
            listenToCollection<PelanggaranRecord>('pelanggarans', (items) => {
              setPelanggarans([...items].sort((a, b) => b.id - a.id));
            }),
            listenToScopedCollection<ChatMessage>(
              'messages',
              [
                where('recipientRole', '==', 'guru'),
                where('recipientId', '==', guruId),
                limit(500),
              ],
              (items) => {
                incomingMsgs = items;
                mergeGuruMsgs();
              }
            ),
            listenToScopedCollection<ChatMessage>(
              'messages',
              [
                where('senderRole', '==', 'guru'),
                where('senderId', '==', guruId),
                limit(500),
              ],
              (items) => {
                sentMsgs = items;
                mergeGuruMsgs();
              }
            )
          );
        } else if (profile.role === 'wali' && typeof profile.santriId === 'number') {
          const santriId = profile.santriId;
          setCurrentUser({
            uid: fbUser.uid,
            email: profile.email || email,
            role: 'wali',
            id: santriId,
            name: profile.displayName || 'Wali Santri',
          });
          setWaliTab('dashboard');

          activeUnsubs.push(
            listenToWaliCollection<Santri>('santris', 'id', santriId, (items) => {
              setSantris(items);
            }),
            listenToCollection<GuruDirectoryEntry>('guruDirectory', (items) => {
              setGuruDirectory([...items].sort((a, b) => a.id - b.id));
            }),
            listenToWaliCollection<AbsensiRecord>('absensis', 'santriId', santriId, (items) => {
              setAbsensis(normalizeAbsensis(items));
            }),
            listenToWaliCollection<PelanggaranRecord>(
              'pelanggarans',
              'santriId',
              santriId,
              (items) => {
                setPelanggarans([...items].sort((a, b) => b.id - a.id));
              }
            ),
            listenToWaliCollection<ChatMessage>('messages', 'santriId', santriId, (items) => {
              setMessages([...items].sort((a, b) => a.id - b.id));
            })
          );
        } else {
          clearProtectedState();
          setCurrentUser(null);
          setUnassignedUser({ uid: fbUser.uid, email, emailVerified });
        }
      } catch (err) {
        console.warn('Auth profile load note:', err);
        clearProtectedState();
        setCurrentUser(null);
        setUnassignedUser({ uid: fbUser.uid, email, emailVerified });
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
      cleanupListeners();
    };
  }, []);

  // Toast trigger
  const showToast = (message: string, type: 'info' | 'success' | 'error' | 'warning' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  };

  const removeToast = (id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Confirm dialog helper
  const openConfirm = (title: string, message: string, onConfirm: () => void) => {
    setConfirmConfig({
      isOpen: true,
      title,
      message,
      onConfirm: () => {
        onConfirm();
        setConfirmConfig((prev) => ({ ...prev, isOpen: false }));
      },
    });
  };

  // Login modal trigger
  const handleOpenLogin = (role: RoleType) => {
    if (currentUser) {
      setShowLandingOverlay(false);
      if (currentUser.role !== role) {
        showToast(
          `Anda sudah masuk sebagai ${currentUser.role.toUpperCase()}. Keluar terlebih dahulu untuk ganti akun.`,
          'info'
        );
      }
      return;
    }
    setLoginRole(role);
    setIsLoginModalOpen(true);
  };

  const handleAuthSuccess = () => {
    setIsLoginModalOpen(false);
    showToast('Autentikasi Firebase berhasil. Memuat hak akses Anda...', 'success');
  };

  const handleLogout = async () => {
    try {
      await signOutUser();
      setAdminTab('santri');
      setGuruTab('absen');
      setWaliTab('dashboard');
      setShowLandingOverlay(false);
      showToast('Anda telah keluar dari sistem.', 'info');
    } catch {
      showToast('Gagal keluar dari sesi autentikasi.', 'error');
    }
  };

  // CMS update with confirmed Firestore sync (Admin only)
  const handleUpdateCMS = async (newCms: LandingCMS): Promise<boolean> => {
    const previous = cms;
    setCms(newCms);
    try {
      await saveCMSToFirestore(newCms);
      return true;
    } catch {
      setCms(previous);
      showToast('Gagal menyimpan ke server Firestore. Perubahan dibatalkan agar tetap sinkron.', 'error');
      return false;
    }
  };

  // Santri Management with Firestore sync (Admin only)
  const handleAddSantri = (newS: Omit<Santri, 'id'>) => {
    const nextId = santris.length > 0 ? Math.max(...santris.map((s) => s.id)) + 1 : 1;
    const santriObj: Santri = {
      ...newS,
      id: nextId,
      qrToken: newS.qrToken || generateRandomQrToken(),
    };
    if (!santriObj.kelasKedua) delete santriObj.kelasKedua;
    setSantris((prev) => [...prev, santriObj]);
    void saveSantriToFirestore(santriObj).catch(() => {
      showToast('Gagal menyimpan santri ke Firestore.', 'error');
    });
  };

  const handleEditSantri = (updated: Santri) => {
    const cleanUpdated: Santri = { ...updated };
    if (!cleanUpdated.kelasKedua) delete cleanUpdated.kelasKedua;
    setSantris((prev) => prev.map((s) => (s.id === cleanUpdated.id ? cleanUpdated : s)));
    void saveSantriToFirestore(cleanUpdated).catch(() => {
      showToast('Gagal memperbarui data santri di Firestore.', 'error');
    });
  };

  const handleDeleteSantri = (id: number) => {
    setSantris((prev) => prev.filter((s) => s.id !== id));
    void deleteSantriFromFirestore(id).catch(() => {
      showToast('Gagal menghapus santri di Firestore.', 'error');
    });
  };

  const handleRegenerateQrToken = (santriId: number) => {
    const target = santris.find((s) => s.id === santriId);
    if (!target) return;
    const updated: Santri = { ...target, qrToken: generateRandomQrToken() };
    setSantris((prev) => prev.map((s) => (s.id === santriId ? updated : s)));
    void saveSantriToFirestore(updated)
      .then(() => {
        showToast(`Kode QR acak baru berhasil dibuat untuk ${target.nama}!`, 'success');
      })
      .catch(() => {
        showToast('Gagal memperbarui kode QR di Firestore.', 'error');
      });
  };

  // Guru Management with Firestore sync (Admin only)
  const handleAddGuru = (newG: Omit<Guru, 'id'>) => {
    const nextId = gurus.length > 0 ? Math.max(...gurus.map((g) => g.id)) + 1 : 1;
    const guruObj: Guru = { ...newG, id: nextId };
    setGurus((prev) => [...prev, guruObj]);
    void saveGuruToFirestore(guruObj).catch(() => {
      showToast('Gagal menyimpan data guru ke Firestore.', 'error');
    });
  };

  const handleEditGuru = (updated: Guru) => {
    setGurus((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    void saveGuruToFirestore(updated).catch(() => {
      showToast('Gagal memperbarui data guru di Firestore.', 'error');
    });
  };

  const handleDeleteGuru = (id: number) => {
    setGurus((prev) => prev.filter((g) => g.id !== id));
    void deleteGuruFromFirestore(id).catch(() => {
      showToast('Gagal menghapus data guru di Firestore.', 'error');
    });
  };

  // Admin-only: Create Firebase Auth Email/Password account for Guru/Wali without signing Admin out
  const handleProvisionAuthAccount = async (params: {
    role: 'guru' | 'wali';
    targetId: number;
    displayName: string;
    email: string;
    initialPassword: string;
  }): Promise<{ uid: string; email: string }> => {
    const created = await createAuthAccountAsAdmin(params.email, params.initialPassword);
    await saveUserProfileToFirestore({
      uid: created.uid,
      email: created.email,
      displayName: params.displayName,
      role: params.role,
      ...(params.role === 'guru' ? { guruId: params.targetId } : { santriId: params.targetId }),
    });

    if (params.role === 'guru') {
      const targetGuru = gurus.find((g) => g.id === params.targetId);
      if (targetGuru) {
        const updatedGuru: Guru = { ...targetGuru, email: created.email, uid: created.uid };
        setGurus((prev) => prev.map((g) => (g.id === updatedGuru.id ? updatedGuru : g)));
        await saveGuruToFirestore(updatedGuru);
      }
    } else {
      const targetSantri = santris.find((s) => s.id === params.targetId);
      if (targetSantri) {
        const updatedSantri: Santri = {
          ...targetSantri,
          waliEmail: created.email,
          waliUid: created.uid,
        };
        setSantris((prev) => prev.map((s) => (s.id === updatedSantri.id ? updatedSantri : s)));
        await saveSantriToFirestore(updatedSantri);
      }
    }

    showToast(
      `Akun ${params.role === 'guru' ? 'Guru' : 'Wali'} (${created.email}) berhasil dibuat di Firebase Auth!`,
      'success'
    );
    return created;
  };

  // Role profile management (/users/{uid}) - Admin only
  const handleSaveUserProfile = async (profile: Omit<UserProfile, 'updatedAt'>) => {
    try {
      await saveUserProfileToFirestore(profile);
      showToast(`Hak akses ${profile.email} (${profile.role.toUpperCase()}) disimpan!`, 'success');
    } catch {
      showToast('Gagal menyimpan hak akses pengguna di Firestore.', 'error');
    }
  };

  const handleDeleteUserProfile = async (uid: string) => {
    try {
      await deleteUserProfileFromFirestore(uid);
      showToast('Hak akses pengguna berhasil dicabut.', 'info');
    } catch {
      showToast('Gagal mencabut hak akses pengguna.', 'error');
    }
  };

  const handleCleanupLegacyPasswords = async () => {
    try {
      const result = await cleanupLegacyPasswordsInFirestore();
      showToast(
        `Pembersihan selesai: ${result.cleanedSantris} santri & ${result.cleanedGurus} guru diperbarui${
          result.deletedAdminCreds ? ', kredensial admin lama dihapus' : ''
        }.`,
        'success'
      );
    } catch {
      showToast('Gagal membersihkan data lama di Firestore.', 'error');
    }
  };

  const handleSeedDemoData = async () => {
    try {
      await seedInitialDataAdminOnly({
        cms: defaultLandingCMS,
        santris: initialSantri,
        gurus: initialGuru,
        absensis: initialAbsensi,
        pelanggarans: initialPelanggaran,
        messages: initialMessages,
      });
      showToast('Data awal contoh berhasil diinisialisasi ke Firestore!', 'success');
    } catch {
      showToast('Gagal menginisialisasi data awal.', 'error');
    }
  };

  // Synchronous guard ref to prevent rapid double-submission race conditions
  const recordedAbsenKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const keys = new Set<string>();
    absensis.forEach((a) => {
      keys.add(`${a.santriId}|${a.tanggal}|${a.sesi || 'madrasah'}`);
    });
    recordedAbsenKeysRef.current = keys;
  }, [absensis]);

  // Batch attendance saving (strictly enforces 1x per session + active time window)
  const handleSaveBatchAbsensi = (
    records: {
      santriId: number;
      tanggal: string;
      status: 'H' | 'S' | 'I' | 'A';
      sesi?: SesiAbsen;
      waktuScan?: string;
      metode?: 'QR_SCAN' | 'MANUAL';
    }[]
  ): { savedCount: number; skippedDuplicate: number; skippedOutOfTime: number } => {
    const now = new Date();
    const toSave: AbsensiRecord[] = [];
    let skippedDuplicate = 0;
    let skippedOutOfTime = 0;

    let nextId = absensis.length > 0 ? Math.max(...absensis.map((a) => a.id)) + 1 : 1;
    const existingKeys = new Set(recordedAbsenKeysRef.current);
    absensis.forEach((a) => {
      existingKeys.add(`${a.santriId}|${a.tanggal}|${a.sesi || 'madrasah'}`);
    });

    records.forEach((rec) => {
      const targetSesi = rec.sesi || 'madrasah';
      const timeCheck = checkSessionTimeWindow(targetSesi, rec.tanggal, cms.jadwalAbsen, now);
      if (!timeCheck.allowed) {
        skippedOutOfTime += 1;
        return;
      }

      const key = `${rec.santriId}|${rec.tanggal}|${targetSesi}`;
      if (existingKeys.has(key)) {
        skippedDuplicate += 1;
        return;
      }

      existingKeys.add(key);
      recordedAbsenKeysRef.current.add(key);
      const newRec: AbsensiRecord = {
        id: nextId++,
        santriId: rec.santriId,
        tanggal: rec.tanggal,
        sesi: targetSesi,
        status: rec.status,
        metode: rec.metode || 'MANUAL',
      };
      if (rec.waktuScan) {
        newRec.waktuScan = rec.waktuScan;
      }
      toSave.push(newRec);
    });

    if (toSave.length > 0) {
      setAbsensis((prev) => {
        const prevKeys = new Set(
          prev.map((a) => `${a.santriId}|${a.tanggal}|${a.sesi || 'madrasah'}`)
        );
        const trulyNew = toSave.filter(
          (r) => !prevKeys.has(`${r.santriId}|${r.tanggal}|${r.sesi || 'madrasah'}`)
        );
        return trulyNew.length > 0 ? [...prev, ...trulyNew] : prev;
      });
      void saveBatchAbsensiToFirestore(toSave).catch(() => {
        showToast('Gagal menyimpan presensi ke Firestore. Presensi ganda ditolak oleh server.', 'error');
      });
    }

    return { savedCount: toSave.length, skippedDuplicate, skippedOutOfTime };
  };

  // Pelanggaran with Firestore sync
  const handleAddPelanggaran = (p: Omit<PelanggaranRecord, 'id'>) => {
    const nextId = pelanggarans.length > 0 ? Math.max(...pelanggarans.map((x) => x.id)) + 1 : 1;
    const newRecord: PelanggaranRecord = { ...p, id: nextId };
    setPelanggarans((prev) => [...prev, newRecord]);
    void savePelanggaranToFirestore(newRecord).catch(() => {
      showToast('Gagal menyimpan catatan pelanggaran ke Firestore.', 'error');
    });
  };

  const handleDeletePelanggaran = (id: number) => {
    setPelanggarans((prev) => prev.filter((p) => p.id !== id));
    void deletePelanggaranFromFirestore(id).catch(() => {
      showToast('Gagal menghapus pelanggaran di Firestore.', 'error');
    });
  };

  // Chat message sending with senderUid & senderId verified by Firestore rules
  const handleAdminSendMessage = (santriId: number, text: string) => {
    if (!currentUser || currentUser.role !== 'admin') return;
    const now = new Date();
    const timeStr = `${now.toISOString().split('T')[0]} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const nextId = messages.length > 0 ? Math.max(...messages.map((m) => m.id)) + 1 : 1;

    const newMsg: ChatMessage = {
      id: nextId,
      santriId,
      senderRole: 'admin',
      senderUid: firebaseUser?.uid || currentUser.uid,
      senderId: 0,
      recipientRole: 'wali',
      recipientId: santriId,
      text,
      time: timeStr,
      readByAdmin: true,
      readByGuru: true,
      readByWali: false,
    };
    setMessages((prev) => [...prev, newMsg]);
    void saveMessageToFirestore(newMsg).catch(() => {
      showToast('Gagal mengirim pesan ke Firestore.', 'error');
    });
  };

  const handleGuruSendMessage = (santriId: number, text: string) => {
    if (!currentUser || currentUser.role !== 'guru' || !currentUser.id) return;
    const now = new Date();
    const timeStr = `${now.toISOString().split('T')[0]} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const nextId = messages.length > 0 ? Math.max(...messages.map((m) => m.id)) + 1 : 1;

    const newMsg: ChatMessage = {
      id: nextId,
      santriId,
      senderRole: 'guru',
      senderUid: firebaseUser?.uid || currentUser.uid,
      senderId: currentUser.id,
      recipientRole: 'wali',
      recipientId: santriId,
      text,
      time: timeStr,
      readByAdmin: false,
      readByGuru: true,
      readByWali: false,
    };
    setMessages((prev) => [...prev, newMsg]);
    void saveMessageToFirestore(newMsg).catch(() => {
      showToast('Gagal mengirim pesan ke Firestore.', 'error');
    });
  };

  const handleWaliSendMessage = (
    recipientRole: 'admin' | 'guru',
    recipientId: number,
    text: string
  ) => {
    if (!currentUser || currentUser.role !== 'wali' || !currentUser.id) return;
    const now = new Date();
    const timeStr = `${now.toISOString().split('T')[0]} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const nextId = messages.length > 0 ? Math.max(...messages.map((m) => m.id)) + 1 : 1;

    const newMsg: ChatMessage = {
      id: nextId,
      santriId: currentUser.id,
      senderRole: 'wali',
      senderUid: firebaseUser?.uid || currentUser.uid,
      senderId: currentUser.id,
      recipientRole,
      recipientId,
      text,
      time: timeStr,
      readByAdmin: false,
      readByGuru: false,
      readByWali: true,
    };
    setMessages((prev) => [...prev, newMsg]);
    void saveMessageToFirestore(newMsg).catch(() => {
      showToast('Gagal mengirim pesan ke Firestore.', 'error');
    });
  };

  const handleMarkMessagesRead = (santriId: number) => {
    if (!currentUser) return;
    if (currentUser.role === 'admin') {
      const unreadIds = messages
        .filter((m) => m.santriId === santriId && !m.readByAdmin)
        .map((m) => m.id);
      if (unreadIds.length === 0) return;
      setMessages((prev) =>
        prev.map((m) => (m.santriId === santriId ? { ...m, readByAdmin: true } : m))
      );
      void markMessagesReadInFirestore(unreadIds, 'admin').catch(() => {});
    } else if (currentUser.role === 'guru' && currentUser.id) {
      const unreadIds = messages
        .filter(
          (m) =>
            m.santriId === santriId &&
            m.recipientRole === 'guru' &&
            m.recipientId === currentUser.id &&
            !m.readByGuru
        )
        .map((m) => m.id);
      if (unreadIds.length === 0) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.santriId === santriId && m.recipientRole === 'guru' && m.recipientId === currentUser.id
            ? { ...m, readByGuru: true }
            : m
        )
      );
      void markMessagesReadInFirestore(unreadIds, 'guru').catch(() => {});
    }
  };

  // Find active teacher/student object
  const currentGuruData =
    currentUser?.role === 'guru' ? gurus.find((g) => g.id === currentUser.id) || null : null;

  const currentSantriData =
    currentUser?.role === 'wali' ? santris.find((s) => s.id === currentUser.id) || null : null;

  // Active portal tab & unread badge for Header hamburger menu
  const currentActiveTab: AdminTab | GuruTab | WaliTab | undefined =
    currentUser && !showLandingOverlay
      ? currentUser.role === 'admin'
        ? adminTab
        : currentUser.role === 'guru'
        ? guruTab
        : waliTab
      : undefined;

  const currentUnreadCount =
    currentUser?.role === 'admin'
      ? messages.filter((m) => m.recipientRole === 'admin' && !m.readByAdmin).length
      : currentUser?.role === 'guru' && currentGuruData
      ? messages.filter(
          (m) => m.recipientRole === 'guru' && m.recipientId === currentGuruData.id && !m.readByGuru
        ).length
      : 0;

  const handleHeaderSelectTab = (tab: string) => {
    setShowLandingOverlay(false);
    if (currentUser?.role === 'admin') {
      setAdminTab(tab as AdminTab);
    } else if (currentUser?.role === 'guru') {
      setGuruTab(tab as GuruTab);
    } else if (currentUser?.role === 'wali') {
      setWaliTab(tab as WaliTab);
    }
  };

  const copyUidToClipboard = async (uid: string) => {
    try {
      await navigator.clipboard.writeText(uid);
      showToast('UID berhasil disalin! Kirimkan ke Admin Pondok.', 'success');
    } catch {
      showToast('Salin UID secara manual dari kotak di layar.', 'warning');
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col bg-slate-50 text-slate-800 antialiased font-sans overflow-x-clip">
      {/* Top Header */}
      <Header
        cms={cms}
        currentUser={showLandingOverlay ? null : currentUser}
        isFirebaseConnected={isFirebaseConnected}
        activeTab={currentActiveTab}
        unreadCount={currentUnreadCount}
        onSelectTab={handleHeaderSelectTab}
        onSelectRole={handleOpenLogin}
        onLogout={() => void handleLogout()}
        onSwitchRole={() => {
          if (currentUser) setShowLandingOverlay((prev) => !prev);
        }}
      />

      {/* Main Content Area */}
      <main className="flex-grow min-w-0 max-w-7xl w-full mx-auto px-3 py-4 sm:p-6 lg:p-8">
        {!authReady && (
          <div className="min-h-[50vh] flex flex-col items-center justify-center text-slate-500 gap-3">
            <i className="fa-solid fa-spinner animate-spin text-2xl text-emerald-700"></i>
            <p className="text-xs font-medium">Memeriksa sesi keamanan Firebase...</p>
          </div>
        )}

        {authReady && unassignedUser && (
          <div className="max-w-lg mx-auto bg-white rounded-3xl border border-amber-200 shadow-lg p-6 sm:p-8 space-y-5 my-8">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center text-2xl mx-auto">
              <i className="fa-solid fa-user-lock"></i>
            </div>
            <div className="text-center space-y-1.5">
              <h2 className="text-xl font-bold text-slate-800">Akun Belum Terhubung ke Peran</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Anda berhasil masuk melalui Firebase Authentication, namun Admin Pondok belum menetapkan peran (Admin, Guru, atau Wali Santri) untuk akun ini. Data santri tetap terkunci demi keamanan.
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Email Akun</span>
                <span className="font-mono font-bold text-slate-800 break-all">{unassignedUser.email || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">UID Firebase (Kirim ke Admin)</span>
                <div className="flex items-center gap-2 mt-1">
                  <code className="flex-1 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-slate-800 break-all">
                    {unassignedUser.uid}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyUidToClipboard(unassignedUser.uid)}
                    className="bg-emerald-800 hover:bg-emerald-900 text-white px-3 py-1.5 rounded-lg font-semibold cursor-pointer shrink-0"
                  >
                    Salin
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full bg-slate-800 hover:bg-slate-900 text-white font-bold py-3 rounded-xl text-xs transition cursor-pointer"
            >
              Keluar / Ganti Akun
            </button>
          </div>
        )}

        {authReady && !unassignedUser && (!currentUser || showLandingOverlay) && (
          <div className="space-y-4">
            {currentUser && showLandingOverlay && (
              <div className="bg-emerald-900 text-white rounded-2xl p-3.5 px-4 flex flex-wrap items-center justify-between gap-2 text-xs shadow">
                <span>
                  Anda sedang masuk sebagai <strong>{currentUser.name}</strong> ({currentUser.role.toUpperCase()}).
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowLandingOverlay(false)}
                    className="bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                  >
                    Kembali ke Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="bg-white/10 hover:bg-white/20 text-white font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                  >
                    Keluar
                  </button>
                </div>
              </div>
            )}
            <LandingView cms={cms} onSelectRole={handleOpenLogin} />
          </div>
        )}

        {authReady && !showLandingOverlay && currentUser?.role === 'admin' && (
          <AdminView
            cms={cms}
            onUpdateCMS={handleUpdateCMS}
            santris={santris}
            onAddSantri={handleAddSantri}
            onEditSantri={handleEditSantri}
            onDeleteSantri={handleDeleteSantri}
            gurus={gurus}
            onAddGuru={handleAddGuru}
            onEditGuru={handleEditGuru}
            onDeleteGuru={handleDeleteGuru}
            userProfiles={userProfiles}
            onSaveUserProfile={handleSaveUserProfile}
            onDeleteUserProfile={handleDeleteUserProfile}
            onProvisionAuthAccount={handleProvisionAuthAccount}
            onRegenerateQrToken={handleRegenerateQrToken}
            onCleanupLegacyPasswords={handleCleanupLegacyPasswords}
            onSeedDemoData={handleSeedDemoData}
            currentAdminEmail={currentUser.email}
            currentAdminName={currentUser.name}
            absensis={absensis}
            pelanggarans={pelanggarans}
            onDeletePelanggaran={handleDeletePelanggaran}
            messages={messages}
            onSendMessage={handleAdminSendMessage}
            onMarkMessagesRead={handleMarkMessagesRead}
            onShowToast={showToast}
            onConfirm={openConfirm}
            activeTab={adminTab}
            onTabChange={setAdminTab}
          />
        )}

        {authReady && !showLandingOverlay && currentUser?.role === 'guru' && (
          currentGuruData ? (
            <GuruView
              currentGuru={currentGuruData}
              santris={santris}
              absensis={absensis}
              jadwalAbsen={cms.jadwalAbsen}
              onSaveBatchAbsensi={handleSaveBatchAbsensi}
              pelanggarans={pelanggarans}
              onAddPelanggaran={handleAddPelanggaran}
              messages={messages}
              onSendMessage={handleGuruSendMessage}
              onMarkMessagesRead={handleMarkMessagesRead}
              onShowToast={showToast}
              activeTab={guruTab}
              onTabChange={setGuruTab}
            />
          ) : (
            <div className="max-w-md mx-auto bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 my-8">
              <i className="fa-solid fa-spinner animate-spin text-2xl text-blue-600"></i>
              <p className="text-xs text-slate-600">Memuat profil guru yang terhubung ke akun Anda...</p>
            </div>
          )
        )}

        {authReady && !showLandingOverlay && currentUser?.role === 'wali' && (
          currentSantriData ? (
            <WaliView
              currentSantri={currentSantriData}
              gurus={guruDirectory}
              absensis={absensis}
              pelanggarans={pelanggarans}
              messages={messages}
              onSendMessage={handleWaliSendMessage}
              onShowToast={showToast}
              activeTab={waliTab}
              onTabChange={setWaliTab}
            />
          ) : (
            <div className="max-w-md mx-auto bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 my-8">
              <i className="fa-solid fa-spinner animate-spin text-2xl text-purple-600"></i>
              <p className="text-xs text-slate-600">Memuat data santri Anda...</p>
            </div>
          )
        )}
      </main>

      {/* Footer */}
      <Footer cms={cms} />

      {/* Modals */}
      <LoginModal
        isOpen={isLoginModalOpen}
        role={loginRole}
        adminWa={cms.waAdmin}
        onClose={() => setIsLoginModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
        onShowToast={showToast}
      />

      <ConfirmModal
        isOpen={confirmConfig.isOpen}
        title={confirmConfig.title}
        message={confirmConfig.message}
        onConfirm={confirmConfig.onConfirm}
        onCancel={() => setConfirmConfig((prev) => ({ ...prev, isOpen: false }))}
      />

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
