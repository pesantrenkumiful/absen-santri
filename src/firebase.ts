import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  EmailAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  linkWithCredential,
  updatePassword,
  setPersistence,
  inMemoryPersistence,
  signOut,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  collection,
  onSnapshot,
  writeBatch,
  getDocs,
  query,
  where,
  limit,
  deleteField,
  serverTimestamp,
  QueryConstraint,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  LandingCMS,
  Santri,
  Guru,
  GuruDirectoryEntry,
  AbsensiRecord,
  PelanggaranRecord,
  ChatMessage,
  UserProfile,
} from './types';
import { generateRandomQrToken, isOpaqueQrToken } from './utils/qrToken';
import { normalizeAdminWa } from './utils/whatsapp';

// Initial bootstrapped admin email (verified via Firebase Authentication email_verified == true)
export const INITIAL_ADMIN_EMAIL = 'pesantrenku.miful@gmail.com';

// Initialize Firebase App
const app = initializeApp(firebaseConfig);

// Initialize Firestore with specific database ID as required
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// ============================================================
// Firebase Authentication Helpers
// ============================================================
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signInWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function sendResetPassword(email: string) {
  return sendPasswordResetEmail(auth, email.trim());
}

export async function signOutUser() {
  return signOut(auth);
}

export function isBootstrapAdminEmail(email?: string | null, emailVerified?: boolean): boolean {
  return Boolean(
    email && emailVerified === true && email.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase()
  );
}

// Secondary Firebase app instance used ONLY by Admin to create Guru/Wali Auth accounts
// without signing out the Admin's primary Google session or storing passwords in Firestore.
let provisioningApp: ReturnType<typeof initializeApp> | null = null;
function getProvisioningAuth() {
  if (!provisioningApp) {
    provisioningApp = initializeApp(firebaseConfig, 'sipondok-provisioning');
  }
  return getAuth(provisioningApp);
}

export function generateTemporaryPassword(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export async function createAuthAccountAsAdmin(
  email: string,
  initialPassword: string
): Promise<{ uid: string; email: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || initialPassword.length < 6) {
    throw new Error('Email wajib diisi dan kata sandi minimal 6 karakter.');
  }
  const secAuth = getProvisioningAuth();
  await setPersistence(secAuth, inMemoryPersistence);
  try {
    const cred = await createUserWithEmailAndPassword(secAuth, cleanEmail, initialPassword);
    const uid = cred.user.uid;
    return { uid, email: cleanEmail };
  } finally {
    await signOut(secAuth).catch(() => {});
  }
}

// Allows the currently signed-in Admin to attach or update a separate Firebase Auth password
// (NOT their Google account password, and NEVER stored in Firestore).
export async function setAdminAppPassword(newPassword: string): Promise<'linked' | 'updated'> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Silakan login terlebih dahulu sebagai Admin.');
  }
  if (newPassword.length < 6) {
    throw new Error('Password minimal 6 karakter.');
  }

  const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  if (hasPasswordProvider) {
    await updatePassword(user, newPassword);
    return 'updated';
  }
  const credential = EmailAuthProvider.credential(user.email, newPassword);
  await linkWithCredential(user, credential);
  return 'linked';
}

// ============================================================
// Connection Check (public non-PII probe document)
// ============================================================
export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firebase is offline. Local view will be limited.');
    }
    return false;
  }
}

// ============================================================
// User Role Profile Persistence (/users/{uid})
// ============================================================
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
    return null;
  }
}

export async function saveUserProfileToFirestore(profile: Omit<UserProfile, 'updatedAt'>) {
  const path = `users/${profile.uid}`;
  try {
    const cleanProfile: Record<string, unknown> = {
      uid: profile.uid,
      email: profile.email.trim().toLowerCase(),
      role: profile.role,
      displayName: profile.displayName.trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (profile.role === 'guru' && typeof profile.guruId === 'number') {
      cleanProfile.guruId = profile.guruId;
    }
    if (profile.role === 'wali' && typeof profile.santriId === 'number') {
      cleanProfile.santriId = profile.santriId;
    }
    await setDoc(doc(db, 'users', profile.uid), cleanProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteUserProfileFromFirestore(uid: string) {
  const path = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ============================================================
// CMS Persistence (public read, Admin write only)
// ============================================================
export async function saveCMSToFirestore(cms: LandingCMS) {
  const path = 'settings/cms';
  try {
    const cleanCms: Record<string, unknown> = Object.fromEntries(
      Object.entries(cms).filter(([, value]) => value !== undefined)
    );
    if (typeof cleanCms.waAdmin === 'string') {
      cleanCms.waAdmin = normalizeAdminWa(cleanCms.waAdmin);
    }
    if (typeof cleanCms.telpWA === 'string') {
      cleanCms.telpWA = cleanCms.telpWA.trim().slice(0, 40);
    }
    await setDoc(doc(db, 'settings', 'cms'), cleanCms);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ============================================================
// Santri Persistence (ZERO password fields ever stored!)
// ============================================================
function sanitizeSantriPayload(santri: Santri): Record<string, unknown> {
  const token = santri.qrToken && isOpaqueQrToken(santri.qrToken)
    ? santri.qrToken.trim()
    : generateRandomQrToken();

  const payload: Record<string, unknown> = {
    id: santri.id,
    nis: santri.nis.trim().slice(0, 40),
    nama: santri.nama.trim().slice(0, 120),
    kelas: santri.kelas,
    jk: santri.jk,
    wali: santri.wali.trim().slice(0, 120),
    hp: (santri.hp || '').trim().slice(0, 30),
    qrToken: token,
  };
  if (santri.kelasKedua) payload.kelasKedua = santri.kelasKedua;
  if (santri.waliEmail) payload.waliEmail = santri.waliEmail.trim().toLowerCase().slice(0, 160);
  if (santri.waliUid) payload.waliUid = santri.waliUid.trim().slice(0, 128);
  if (santri.foto) payload.foto = santri.foto.slice(0, 50000);
  return payload;
}

export async function saveSantriToFirestore(santri: Santri) {
  const path = `santris/${santri.id}`;
  try {
    await setDoc(doc(db, 'santris', String(santri.id)), sanitizeSantriPayload(santri));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteSantriFromFirestore(santriId: number) {
  const path = `santris/${santriId}`;
  try {
    await deleteDoc(doc(db, 'santris', String(santriId)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ============================================================
// Guru Persistence (ZERO password fields ever stored!)
// Mirrors non-PII summary into /guruDirectory/{id} for Wali chat
// ============================================================
function sanitizeGuruPayload(guru: Guru): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: guru.id,
    username: guru.username.trim().slice(0, 60),
    nama: guru.nama.trim().slice(0, 120),
    mapel: (guru.mapel || '').trim().slice(0, 160),
    telp: (guru.telp || '').trim().slice(0, 30),
    assignedClasses: (guru.assignedClasses || []).slice(0, 30),
  };
  if (guru.email) payload.email = guru.email.trim().toLowerCase().slice(0, 160);
  if (guru.uid) payload.uid = guru.uid.trim().slice(0, 128);
  return payload;
}

function toGuruDirectoryEntry(guru: Guru): GuruDirectoryEntry {
  return {
    id: guru.id,
    nama: guru.nama.trim().slice(0, 120),
    mapel: (guru.mapel || '').trim().slice(0, 160),
    assignedClasses: (guru.assignedClasses || []).slice(0, 30),
  };
}

export async function saveGuruToFirestore(guru: Guru) {
  const path = `gurus/${guru.id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'gurus', String(guru.id)), sanitizeGuruPayload(guru));
    batch.set(doc(db, 'guruDirectory', String(guru.id)), toGuruDirectoryEntry(guru));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteGuruFromFirestore(guruId: number) {
  const path = `gurus/${guruId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'gurus', String(guruId)));
    batch.delete(doc(db, 'guruDirectory', String(guruId)));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ============================================================
// Absensi Persistence (deterministic doc ID prevents duplicate attendance)
// ============================================================
export async function saveBatchAbsensiToFirestore(records: AbsensiRecord[]) {
  const path = 'absensis';
  try {
    const batch = writeBatch(db);
    records.forEach((rec) => {
      const sesiKey = rec.sesi || 'madrasah';
      const deterministicDocId = `${rec.tanggal}_${sesiKey}_${rec.santriId}`;
      const docRef = doc(db, 'absensis', deterministicDocId);
      const cleanRec: Record<string, unknown> = {
        id: rec.id,
        santriId: rec.santriId,
        tanggal: rec.tanggal,
        sesi: sesiKey,
        status: rec.status,
        metode: rec.metode || 'MANUAL',
      };
      if (rec.waktuScan) cleanRec.waktuScan = rec.waktuScan.slice(0, 20);
      batch.set(docRef, cleanRec);
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ============================================================
// Pelanggaran Persistence
// ============================================================
export async function savePelanggaranToFirestore(p: PelanggaranRecord) {
  const path = `pelanggarans/${p.id}`;
  try {
    const cleanPel: Record<string, unknown> = {
      id: p.id,
      santriId: p.santriId,
      tanggal: p.tanggal,
      pelanggaran: p.pelanggaran.trim().slice(0, 500),
      kategori: p.kategori,
      sanksi: p.sanksi.trim().slice(0, 1000),
    };
    await setDoc(doc(db, 'pelanggarans', String(p.id)), cleanPel);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePelanggaranFromFirestore(id: number) {
  const path = `pelanggarans/${id}`;
  try {
    await deleteDoc(doc(db, 'pelanggarans', String(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ============================================================
// Chat Messages Persistence (scoped by senderUid / senderId / santriId)
// ============================================================
export async function saveMessageToFirestore(msg: ChatMessage) {
  const path = `messages/${msg.id}`;
  try {
    const cleanMsg: Record<string, unknown> = {
      id: msg.id,
      santriId: msg.santriId,
      senderRole: msg.senderRole,
      senderUid: msg.senderUid || auth.currentUser?.uid || '',
      senderId: typeof msg.senderId === 'number' ? msg.senderId : 0,
      recipientRole: msg.recipientRole,
      recipientId: msg.recipientId,
      text: msg.text.trim().slice(0, 2000),
      time: msg.time,
      readByAdmin: Boolean(msg.readByAdmin),
      readByGuru: Boolean(msg.readByGuru),
      readByWali: Boolean(msg.readByWali),
    };
    await setDoc(doc(db, 'messages', String(msg.id)), cleanMsg);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function markMessagesReadInFirestore(
  messageIds: number[],
  role: 'admin' | 'guru' | 'wali'
) {
  if (messageIds.length === 0) return;
  const path = 'messages';
  try {
    const batch = writeBatch(db);
    messageIds.forEach((id) => {
      const docRef = doc(db, 'messages', String(id));
      if (role === 'admin') batch.update(docRef, { readByAdmin: true });
      if (role === 'guru') batch.update(docRef, { readByGuru: true });
      if (role === 'wali') batch.update(docRef, { readByWali: true });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ============================================================
// Scoped Realtime Listeners (bounded with limit & role-scoped filters)
// ============================================================
export function listenToScopedCollection<T>(
  collectionName: string,
  constraints: QueryConstraint[],
  onData: (items: T[]) => void,
  onError?: (err: unknown) => void
) {
  const q = query(collection(db, collectionName), ...constraints);
  return onSnapshot(
    q,
    (snapshot) => {
      const items: T[] = [];
      snapshot.forEach((docSnap) => {
        items.push(docSnap.data() as T);
      });
      onData(items);
    },
    (err) => {
      console.warn(`Firestore listener notice (${collectionName}):`, err.message);
      if (onError) onError(err);
    }
  );
}

export function listenToCollection<T>(
  collectionName: string,
  onData: (items: T[]) => void,
  onError?: (err: unknown) => void,
  maxDocs = 500
) {
  return listenToScopedCollection<T>(collectionName, [limit(maxDocs)], onData, onError);
}

export function listenToWaliCollection<T>(
  collectionName: string,
  field: 'id' | 'santriId',
  santriId: number,
  onData: (items: T[]) => void,
  onError?: (err: unknown) => void
) {
  return listenToScopedCollection<T>(
    collectionName,
    [where(field, '==', santriId), limit(500)],
    onData,
    onError
  );
}

export function listenToDocument<T>(
  collectionName: string,
  docId: string,
  onData: (data: T | null) => void,
  onError?: (err: unknown) => void
) {
  return onSnapshot(
    doc(db, collectionName, docId),
    (snap) => {
      if (snap.exists()) {
        onData(snap.data() as T);
      } else {
        onData(null);
      }
    },
    (err) => {
      console.warn(`Firestore doc listener notice (${collectionName}/${docId}):`, err.message);
      if (onError) onError(err);
    }
  );
}

// ============================================================
// Admin-Only One-Time Cleanup: Strip Legacy Passwords & Backfill Opaque QR Tokens
// ============================================================
export async function cleanupLegacyPasswordsInFirestore(): Promise<{
  deletedAdminCreds: boolean;
  cleanedSantris: number;
  cleanedGurus: number;
}> {
  let deletedAdminCreds = false;
  let cleanedSantris = 0;
  let cleanedGurus = 0;

  // 1. Delete legacy settings/adminCredentials document
  try {
    await deleteDoc(doc(db, 'settings', 'adminCredentials'));
    deletedAdminCreds = true;
  } catch {
    // Document may already be deleted or absent
  }

  // 2. Remove passWali from all santris & backfill random opaque qrToken
  const santriSnap = await getDocs(query(collection(db, 'santris'), limit(1000)));
  if (!santriSnap.empty) {
    const batch = writeBatch(db);
    santriSnap.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const updates: Record<string, unknown> = {};
      if ('passWali' in data) {
        updates.passWali = deleteField();
      }
      if (typeof data.qrToken !== 'string' || !isOpaqueQrToken(data.qrToken)) {
        updates.qrToken = generateRandomQrToken();
      }
      if (Object.keys(updates).length > 0) {
        batch.update(docSnap.ref, updates);
        cleanedSantris += 1;
      }
    });
    if (cleanedSantris > 0) {
      await batch.commit();
    }
  }

  // 3. Remove pass from all gurus & sync non-PII guruDirectory
  const guruSnap = await getDocs(query(collection(db, 'gurus'), limit(500)));
  if (!guruSnap.empty) {
    const batch = writeBatch(db);
    guruSnap.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      if ('pass' in data) {
        batch.update(docSnap.ref, { pass: deleteField() });
        cleanedGurus += 1;
      }
      if (typeof data.id === 'number' && typeof data.nama === 'string') {
        batch.set(doc(db, 'guruDirectory', String(data.id)), {
          id: data.id,
          nama: String(data.nama).slice(0, 120),
          mapel: String(data.mapel || '').slice(0, 160),
          assignedClasses: Array.isArray(data.assignedClasses)
            ? data.assignedClasses.slice(0, 30)
            : [],
        });
      }
    });
    await batch.commit();
  }

  return { deletedAdminCreds, cleanedSantris, cleanedGurus };
}

// ============================================================
// Admin-Only Explicit Initial Data Seeder (never runs on mount!)
// ============================================================
export async function seedInitialDataAdminOnly(data: {
  cms: LandingCMS;
  santris: Santri[];
  gurus: Guru[];
  absensis: AbsensiRecord[];
  pelanggarans: PelanggaranRecord[];
  messages: ChatMessage[];
}) {
  const cmsSnap = await getDoc(doc(db, 'settings', 'cms'));
  if (!cmsSnap.exists()) {
    await saveCMSToFirestore(data.cms);
  }

  const santriSnap = await getDocs(query(collection(db, 'santris'), limit(1)));
  if (santriSnap.empty && data.santris.length > 0) {
    const batch = writeBatch(db);
    data.santris.forEach((s) => {
      batch.set(doc(db, 'santris', String(s.id)), sanitizeSantriPayload(s));
    });
    await batch.commit();
  }

  const guruSnap = await getDocs(query(collection(db, 'gurus'), limit(1)));
  if (guruSnap.empty && data.gurus.length > 0) {
    const batch = writeBatch(db);
    data.gurus.forEach((g) => {
      batch.set(doc(db, 'gurus', String(g.id)), sanitizeGuruPayload(g));
      batch.set(doc(db, 'guruDirectory', String(g.id)), toGuruDirectoryEntry(g));
    });
    await batch.commit();
  }
}
