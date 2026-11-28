import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  arrayUnion,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type { MedicalId } from '../models/medicalId';
import {
  DEFAULT_CUSTOM_EMERGENCY_MESSAGE,
  DEFAULT_SAFETY_PREFERENCES,
  type SafetyPreferences,
  type TrustedCircleGroup,
  type TrustedCircleMember,
  type UserProfile,
} from '../models/userProfile';
import { stripSelfSuffix } from '../utils/circleHelpers';
import {
  clampString,
  generateCircleInviteCode,
  isFirestoreOfflineError,
  sanitizeAvatarPathForFirestore,
  sanitizeCirclesForFirestore,
  sanitizeFirestoreId,
  sanitizeInviteCode,
  sanitizeMedicalIdForFirestore,
  sanitizePreferencesForFirestore,
  sanitizeWhatsappContactsForFirestore,
} from '../utils/firebaseHelpers';
import type { EmergencyWhatsappContact } from '../utils/whatsappContacts';
import {
  OperationType,
  getFirebaseServices,
  handleFirestoreError,
  isFirebaseConfigured,
} from './firebaseClient';
import { whatsappContactsService } from './whatsappContactsService';

const STORAGE_USER_KEY = 'bantuwarga_user_profile_v1';
export const STORAGE_EMERGENCY_TEMPLATE_KEY =
  'bantuwarga_emergency_message_template_v1';

type UserListener = (user: UserProfile | null) => void;
type AuthStateListener = (state: {
  user: UserProfile | null;
  authReady: boolean;
}) => void;

export function loadSavedEmergencyTemplate(): string {
  try {
    const saved = localStorage.getItem(STORAGE_EMERGENCY_TEMPLATE_KEY);
    if (saved && saved.trim() !== '') {
      return saved;
    }
  } catch {
    // Abaikan jika localStorage tidak tersedia.
  }
  return DEFAULT_CUSTOM_EMERGENCY_MESSAGE;
}

export function saveEmergencyTemplate(template: string): void {
  try {
    localStorage.setItem(STORAGE_EMERGENCY_TEMPLATE_KEY, template);
  } catch {
    // Abaikan jika localStorage tidak tersedia.
  }
}

export function hasFirebaseGoogleConfig(): boolean {
  return isFirebaseConfigured();
}

function createEmptyMedicalId(emergencyContactName = ''): MedicalId {
  return {
    bloodType: '',
    allergies: '',
    medicalConditions: '',
    medications: '',
    emergencyContactName: clampString(emergencyContactName, 120),
    emergencyContactPhone: '',
    notes: '',
  };
}

function createStarterProfile(params: {
  userId: string;
  fullName: string;
  phoneNumber: string;
  email: string;
  avatarPath?: string;
  circle: TrustedCircleGroup;
}): UserProfile {
  const cleanName = stripSelfSuffix(params.fullName) || 'Pengguna BantuWarga';
  return {
    userId: params.userId,
    fullName: cleanName,
    phoneNumber: params.phoneNumber,
    email: params.email,
    avatarPath: params.avatarPath,
    isPhoneVerified: params.phoneNumber.trim().length >= 8,
    isEmailVerified: true,
    activeCircleId: params.circle.circleId,
    activeCircleName: params.circle.name,
    circles: [params.circle],
    medicalId: createEmptyMedicalId(),
    trustedCircle: [],
    preferences: {
      ...DEFAULT_SAFETY_PREFERENCES,
      customEmergencyMessage: loadSavedEmergencyTemplate(),
    },
  };
}

interface FirestoreUserDocData {
  userId: string;
  fullName: string;
  phoneNumber?: string;
  email: string;
  avatarPath?: string | null;
  activeCircleId: string;
  activeCircleName: string;
  circles: TrustedCircleGroup[];
  medicalId: Partial<MedicalId>;
  preferences: Partial<SafetyPreferences>;
  whatsappContacts?: EmergencyWhatsappContact[];
}

function docToUserProfile(data: FirestoreUserDocData): UserProfile {
  const circles = Array.isArray(data.circles)
    ? sanitizeCirclesForFirestore(data.circles)
    : [];
  const activeCircle =
    circles.find((c) => c.circleId === data.activeCircleId) ?? circles[0];

  const med = data.medicalId ?? {};
  const prefs = data.preferences ?? {};

  return {
    userId: data.userId,
    fullName: stripSelfSuffix(data.fullName) || 'Pengguna BantuWarga',
    phoneNumber: typeof data.phoneNumber === 'string' ? data.phoneNumber : '',
    email: data.email,
    avatarPath: typeof data.avatarPath === 'string' ? data.avatarPath : undefined,
    isPhoneVerified:
      typeof data.phoneNumber === 'string' && data.phoneNumber.trim().length >= 8,
    isEmailVerified: true,
    activeCircleId: activeCircle?.circleId ?? '',
    activeCircleName: activeCircle?.name ?? '',
    circles,
    medicalId: {
      bloodType: med.bloodType ?? '',
      allergies: med.allergies ?? '',
      medicalConditions: med.medicalConditions ?? '',
      medications: med.medications ?? '',
      emergencyContactName: med.emergencyContactName ?? '',
      emergencyContactPhone: med.emergencyContactPhone ?? '',
      notes: med.notes ?? '',
    },
    trustedCircle: [],
    preferences: {
      ...DEFAULT_SAFETY_PREFERENCES,
      ...prefs,
      customEmergencyMessage:
        typeof prefs.customEmergencyMessage === 'string' &&
        prefs.customEmergencyMessage.trim() !== ''
          ? prefs.customEmergencyMessage
          : loadSavedEmergencyTemplate(),
    },
  };
}

class AuthService {
  private currentUserState: UserProfile | null = null;
  private authReadyState = false;
  private listeners = new Set<UserListener>();
  private authStateListeners = new Set<AuthStateListener>();
  private userDocUnsub: Unsubscribe | null = null;
  private activeUid: string | null = null;
  private handlingAuthPromise: Promise<void> | null = null;
  private handlingAuthUid: string | null = null;
  private bootstrappedUids = new Set<string>();

  constructor() {
    this.init();
  }

  private init(): void {
    const { auth, db, isConfigured } = getFirebaseServices();
    if (!isConfigured || !auth || !db) {
      // Mode pengembangan awal tanpa variabel Firebase: baca cache lokal dengan aman tanpa crash.
      this.currentUserState = this.loadFromStorage();
      this.authReadyState = true;
      return;
    }

    // Daftarkan sinkronisasi kontak WA -> Firestore /users/{uid}.whatsappContacts
    whatsappContactsService.setCloudPersister(async (contacts) => {
      if (!this.activeUid) return;
      await this.persistUserPatch(this.activeUid, {
        whatsappContacts: sanitizeWhatsappContactsForFirestore(contacts),
      });
    });

    onAuthStateChanged(
      auth,
      (fbUser) => {
        void this.handleFirebaseAuthStateChanged(fbUser);
      },
      (err) => {
        console.error('Firebase Auth state error:', err);
        this.authReadyState = true;
        this.emit();
      },
    );
  }

  private async handleFirebaseAuthStateChanged(
    fbUser: FirebaseUser | null,
  ): Promise<void> {
    const nextUid = fbUser?.uid ?? null;
    if (nextUid && this.handlingAuthPromise && this.handlingAuthUid === nextUid) {
      return this.handlingAuthPromise;
    }

    const run = async (): Promise<void> => {
      if (this.userDocUnsub) {
        this.userDocUnsub();
        this.userDocUnsub = null;
      }

      if (!fbUser) {
        this.activeUid = null;
        this.bootstrappedUids.clear();
        this.writeStorage(null);
        this.currentUserState = null;
        this.authReadyState = true;
        this.emit();
        return;
      }

      const { db } = getFirebaseServices();
      if (!db) {
        this.authReadyState = true;
        this.emit();
        return;
      }

      this.activeUid = fbUser.uid;

      // Hidrasi instan dari cache lokal jika tersedia agar aplikasi tetap responsif saat jaringan lambat/offline.
      const localCached = this.loadFromStorage();
      if (localCached && localCached.userId === fbUser.uid && !this.currentUserState) {
        this.currentUserState = localCached;
        this.authReadyState = true;
        this.emit();
      }

      const userPath = `users/${fbUser.uid}`;
      const userRef = doc(db, 'users', fbUser.uid);
      let checkedServer = false;

      try {
        const existingSnap = await getDoc(userRef);
        checkedServer = true;
        if (!existingSnap.exists()) {
          this.bootstrappedUids.add(fbUser.uid);
          await this.bootstrapNewUserDoc(fbUser);
        }
      } catch (error) {
        if (isFirestoreOfflineError(error)) {
          try {
            const cacheSnap = await getDocFromCache(userRef);
            if (cacheSnap.exists()) {
              const profile = docToUserProfile(
                cacheSnap.data() as FirestoreUserDocData,
              );
              this.currentUserState = profile;
              this.writeStorage(profile);
            }
          } catch {
            // Cache Firestore belum tersedia; onSnapshot akan menyinkronkan saat online.
          }
          this.authReadyState = true;
          this.emit();
        } else {
          this.authReadyState = true;
          this.emit();
          handleFirestoreError(error, OperationType.GET, userPath);
        }
      }

      this.userDocUnsub = onSnapshot(
        userRef,
        (snap) => {
          if (!snap.exists()) {
            if (
              !snap.metadata.fromCache &&
              !checkedServer &&
              !this.bootstrappedUids.has(fbUser.uid)
            ) {
              this.bootstrappedUids.add(fbUser.uid);
              void this.bootstrapNewUserDoc(fbUser);
            }
            this.authReadyState = true;
            this.emit();
            return;
          }
          const raw = snap.data() as FirestoreUserDocData;
          const profile = docToUserProfile(raw);
          this.currentUserState = profile;
          this.writeStorage(profile);
          saveEmergencyTemplate(profile.preferences.customEmergencyMessage);
          if (Array.isArray(raw.whatsappContacts)) {
            whatsappContactsService.replaceFromCloud(raw.whatsappContacts);
          }
          this.authReadyState = true;
          this.emit();
        },
        (error) => {
          this.authReadyState = true;
          this.emit();
          if (isFirestoreOfflineError(error)) {
            return;
          }
          handleFirestoreError(error, OperationType.GET, userPath);
        },
      );
    };

    this.handlingAuthUid = nextUid;
    const promise = run().finally(() => {
      if (this.handlingAuthPromise === promise) {
        this.handlingAuthPromise = null;
        this.handlingAuthUid = null;
      }
    });
    this.handlingAuthPromise = promise;
    return promise;
  }

  private async bootstrapNewUserDoc(fbUser: FirebaseUser): Promise<void> {
    const { db } = getFirebaseServices();
    if (!db) return;

    const uid = sanitizeFirestoreId(fbUser.uid);
    const circleId = sanitizeFirestoreId(
      `circle-${uid.slice(0, 12)}-${Date.now().toString(36)}`,
    );
    const inviteCode = generateCircleInviteCode();
    const circleName = 'Circle Utama';

    const circlePath = `circles/${circleId}`;
    try {
      await setDoc(doc(db, 'circles', circleId), {
        circleId,
        name: circleName,
        inviteCode,
        ownerId: uid,
        memberIds: [uid],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, circlePath);
    }

    const invitePath = `circleInvites/${inviteCode}`;
    try {
      await setDoc(doc(db, 'circleInvites', inviteCode), {
        inviteCode,
        circleId,
        circleName,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, invitePath);
    }

    const profile = createStarterProfile({
      userId: uid,
      fullName: fbUser.displayName ?? 'Pengguna BantuWarga',
      phoneNumber: fbUser.phoneNumber ?? '',
      email: fbUser.email ?? `${uid}@bantuwarga.app`,
      avatarPath: sanitizeAvatarPathForFirestore(fbUser.photoURL) ?? undefined,
      circle: { circleId, name: circleName, inviteCode },
    });

    const localWaContacts = sanitizeWhatsappContactsForFirestore(
      whatsappContactsService.getContacts(),
    );

    const userPath = `users/${uid}`;
    try {
      await setDoc(doc(db, 'users', uid), {
        userId: profile.userId,
        fullName: clampString(profile.fullName, 120) || 'Pengguna BantuWarga',
        phoneNumber: clampString(profile.phoneNumber, 32),
        email: clampString(profile.email, 160),
        avatarPath: sanitizeAvatarPathForFirestore(profile.avatarPath),
        activeCircleId: profile.activeCircleId,
        activeCircleName: clampString(profile.activeCircleName, 80),
        circles: sanitizeCirclesForFirestore(profile.circles),
        medicalId: sanitizeMedicalIdForFirestore(profile.medicalId),
        preferences: sanitizePreferencesForFirestore(profile.preferences),
        whatsappContacts: localWaContacts,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  }

  private async persistUserPatch(
    uid: string,
    patch: Record<string, unknown>,
  ): Promise<void> {
    const { db, isConfigured } = getFirebaseServices();
    if (!isConfigured || !db) return;

    const userPath = `users/${uid}`;
    try {
      await updateDoc(doc(db, 'users', uid), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }

  private loadFromStorage(): UserProfile | null {
    try {
      const raw = localStorage.getItem(STORAGE_USER_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as UserProfile;
      return {
        ...parsed,
        fullName: stripSelfSuffix(parsed.fullName) || 'Pengguna BantuWarga',
        trustedCircle: Array.isArray(parsed.trustedCircle)
          ? parsed.trustedCircle
          : [],
        preferences: {
          ...DEFAULT_SAFETY_PREFERENCES,
          ...parsed.preferences,
          customEmergencyMessage:
            parsed.preferences?.customEmergencyMessage ??
            loadSavedEmergencyTemplate(),
        },
      };
    } catch {
      return null;
    }
  }

  private writeStorage(user: UserProfile | null): void {
    try {
      if (user) {
        localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user));
        saveEmergencyTemplate(user.preferences.customEmergencyMessage);
      } else {
        localStorage.removeItem(STORAGE_USER_KEY);
      }
    } catch {
      // Abaikan jika penyimpanan browser penuh atau diblokir.
    }
  }

  private persistLocal(user: UserProfile | null): void {
    this.currentUserState = user;
    this.writeStorage(user);
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.currentUserState);
    }
    for (const stateListener of this.authStateListeners) {
      stateListener({
        user: this.currentUserState,
        authReady: this.authReadyState,
      });
    }
  }

  get currentUser(): UserProfile | null {
    return this.currentUserState;
  }

  get isAuthReady(): boolean {
    return this.authReadyState;
  }

  subscribe(listener: UserListener): () => void {
    this.listeners.add(listener);
    listener(this.currentUserState);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeAuthState(listener: AuthStateListener): () => void {
    this.authStateListeners.add(listener);
    listener({
      user: this.currentUserState,
      authReady: this.authReadyState,
    });
    return () => {
      this.authStateListeners.delete(listener);
    };
  }

  async signInWithFirebaseGoogle(): Promise<UserProfile | null> {
    const { auth, isConfigured } = getFirebaseServices();
    if (!isConfigured || !auth) {
      throw new Error(
        'Konfigurasi Firebase belum tersedia di environment aplikasi.',
      );
    }

    if (Capacitor.isNativePlatform()) {
      const nativeResult = await FirebaseAuthentication.signInWithGoogle({ useCredentialManager: false });
      const idToken = nativeResult.credential?.idToken;
      if (!idToken) {
        throw new Error('Gagal mendapatkan ID token Google dari perangkat Android.');
      }
      const credential = GoogleAuthProvider.credential(idToken);
      const userCredential = await signInWithCredential(auth, credential);
      await this.handleFirebaseAuthStateChanged(userCredential.user);
      return this.currentUserState;
    }

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, provider);
    await this.handleFirebaseAuthStateChanged(result.user);
    return this.currentUserState;
  }

  // Fallback hanya digunakan ketika konfigurasi Firebase sengaja belum diisi di dev lokal.
  async requestOtp(_params: { phoneNumber: string; email: string }): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  async verifyOtpAndSignIn(params: {
    fullName: string;
    phoneNumber: string;
    email: string;
    otpCode: string;
    avatarPath?: string;
  }): Promise<UserProfile> {
    if (isFirebaseConfigured()) {
      throw new Error('Gunakan Masuk dengan Google saat Firebase aktif.');
    }
    if (params.otpCode.trim().length < 4) {
      throw new Error('Kode OTP minimal 4 digit.');
    }

    const cleanName = stripSelfSuffix(params.fullName) || 'Pengguna BantuWarga';
    const nextProfile = createStarterProfile({
      userId: 'local-user-01',
      fullName: cleanName,
      phoneNumber: params.phoneNumber.trim(),
      email: params.email.trim() || 'user@bantuwarga.local',
      avatarPath: params.avatarPath,
      circle: {
        circleId: 'circle-lokal',
        name: 'Circle Utama',
        inviteCode: 'BW-LOKAL',
      },
    });
    this.persistLocal(nextProfile);
    return nextProfile;
  }

  async updateAvatarPath(avatarPath: string | undefined): Promise<void> {
    if (!this.currentUserState) return;
    const cleanedAvatar = sanitizeAvatarPathForFirestore(avatarPath) ?? undefined;
    const next = { ...this.currentUserState, avatarPath: cleanedAvatar };
    this.persistLocal(next);
    if (isFirebaseConfigured() && this.activeUid) {
      await this.persistUserPatch(this.activeUid, {
        avatarPath: cleanedAvatar ?? null,
      });
    }
  }

  async updateProfileInfo(params: {
    fullName: string;
    phoneNumber: string;
  }): Promise<void> {
    if (!this.currentUserState) return;
    const cleanName =
      clampString(stripSelfSuffix(params.fullName), 120) ||
      this.currentUserState.fullName;
    const cleanPhone = clampString(params.phoneNumber, 32);
    const next: UserProfile = {
      ...this.currentUserState,
      fullName: cleanName,
      phoneNumber: cleanPhone,
      isPhoneVerified: cleanPhone.length >= 8,
    };
    this.persistLocal(next);
    if (isFirebaseConfigured() && this.activeUid) {
      await this.persistUserPatch(this.activeUid, {
        fullName: cleanName,
        phoneNumber: cleanPhone,
      });
    }
  }

  async updateMedicalId(medicalId: MedicalId): Promise<void> {
    if (!this.currentUserState) return;
    const cleaned = sanitizeMedicalIdForFirestore(medicalId);
    const next = { ...this.currentUserState, medicalId: cleaned };
    this.persistLocal(next);
    if (isFirebaseConfigured() && this.activeUid) {
      await this.persistUserPatch(this.activeUid, {
        medicalId: cleaned,
      });
    }
  }

  async updatePreferences(preferences: SafetyPreferences): Promise<void> {
    if (!this.currentUserState) return;
    const cleaned = sanitizePreferencesForFirestore(preferences);
    saveEmergencyTemplate(cleaned.customEmergencyMessage);
    const next = { ...this.currentUserState, preferences: cleaned };
    this.persistLocal(next);
    if (isFirebaseConfigured() && this.activeUid) {
      await this.persistUserPatch(this.activeUid, {
        preferences: cleaned,
      });
    }
  }

  async incrementSosCountToday(): Promise<void> {
    if (!this.currentUserState) return;
    const prefs = this.currentUserState.preferences;
    await this.updatePreferences({
      ...prefs,
      sosTriggeredToday: prefs.sosTriggeredToday + 1,
    });
  }

  async switchActiveCircle(circleId: string): Promise<void> {
    if (!this.currentUserState) return;
    const found =
      this.currentUserState.circles.find((c) => c.circleId === circleId) ??
      this.currentUserState.circles[0];
    if (!found) return;
    const next = {
      ...this.currentUserState,
      activeCircleId: found.circleId,
      activeCircleName: found.name,
    };
    this.persistLocal(next);
    if (isFirebaseConfigured() && this.activeUid) {
      await this.persistUserPatch(this.activeUid, {
        activeCircleId: found.circleId,
        activeCircleName: clampString(found.name, 80),
      });
    }
  }

  async createCircle(name: string): Promise<TrustedCircleGroup> {
    const cleanName = clampString(name, 80) || 'Circle Baru';
    const uid = this.activeUid ?? this.currentUserState?.userId ?? 'user-01';
    const circleId = sanitizeFirestoreId(
      `circle-${uid.slice(0, 10)}-${Date.now().toString(36)}`,
    );
    const inviteCode = generateCircleInviteCode();
    const created: TrustedCircleGroup = {
      circleId,
      name: cleanName,
      inviteCode,
    };

    const { db, isConfigured } = getFirebaseServices();
    if (isConfigured && db && this.activeUid) {
      if ((this.currentUserState?.circles.length ?? 0) >= 20) {
        throw new Error('Maksimal 20 Circle per akun tercapai.');
      }
      const circlePath = `circles/${circleId}`;
      try {
        await setDoc(doc(db, 'circles', circleId), {
          circleId,
          name: cleanName,
          inviteCode,
          ownerId: this.activeUid,
          memberIds: [this.activeUid],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, circlePath);
      }

      const invitePath = `circleInvites/${inviteCode}`;
      try {
        await setDoc(doc(db, 'circleInvites', inviteCode), {
          inviteCode,
          circleId,
          circleName: cleanName,
          ownerId: this.activeUid,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, invitePath);
      }
    }

    if (this.currentUserState) {
      const nextCircles = sanitizeCirclesForFirestore([
        ...this.currentUserState.circles,
        created,
      ]);
      const next: UserProfile = {
        ...this.currentUserState,
        circles: nextCircles,
        activeCircleId: created.circleId,
        activeCircleName: created.name,
      };
      this.persistLocal(next);
      if (isConfigured && this.activeUid) {
        await this.persistUserPatch(this.activeUid, {
          circles: nextCircles,
          activeCircleId: created.circleId,
          activeCircleName: created.name,
        });
      }
    }
    return created;
  }

  async joinCircleByCode(inviteCode: string): Promise<TrustedCircleGroup> {
    const code = sanitizeInviteCode(inviteCode);
    if (code.length < 4) {
      throw new Error('Masukkan kode undangan Circle minimal 4 karakter.');
    }

    const { db, isConfigured } = getFirebaseServices();
    if (isConfigured && db && this.activeUid) {
      const invitePath = `circleInvites/${code}`;
      let inviteSnap;
      try {
        inviteSnap = await getDoc(doc(db, 'circleInvites', code));
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, invitePath);
      }

      if (!inviteSnap.exists()) {
        throw new Error(`Kode undangan "${code}" tidak ditemukan.`);
      }

      const inviteData = inviteSnap.data() as {
        circleId: string;
        circleName: string;
        inviteCode: string;
      };

      const targetCircle: TrustedCircleGroup = {
        circleId: inviteData.circleId,
        name: clampString(inviteData.circleName, 80) || 'Circle',
        inviteCode: code,
      };

      const alreadyMember = this.currentUserState?.circles.some(
        (c) => c.circleId === targetCircle.circleId,
      );

      if (!alreadyMember) {
        if ((this.currentUserState?.circles.length ?? 0) >= 20) {
          throw new Error('Maksimal 20 Circle per akun tercapai.');
        }

        const circlePath = `circles/${targetCircle.circleId}`;
        try {
          await updateDoc(doc(db, 'circles', targetCircle.circleId), {
            memberIds: arrayUnion(this.activeUid),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, circlePath);
        }
      }

      if (this.currentUserState) {
        const nextCircles = alreadyMember
          ? this.currentUserState.circles
          : sanitizeCirclesForFirestore([
              ...this.currentUserState.circles,
              targetCircle,
            ]);

        const next: UserProfile = {
          ...this.currentUserState,
          circles: nextCircles,
          activeCircleId: targetCircle.circleId,
          activeCircleName: targetCircle.name,
        };
        this.persistLocal(next);
        await this.persistUserPatch(this.activeUid, {
          circles: nextCircles,
          activeCircleId: targetCircle.circleId,
          activeCircleName: targetCircle.name,
        });
      }

      return targetCircle;
    }

    // Mode non-Firebase lokal
    const joined: TrustedCircleGroup = {
      circleId: sanitizeFirestoreId(`circle-join-${code.toLowerCase()}`),
      name: `Circle ${code}`,
      inviteCode: code,
    };

    if (this.currentUserState) {
      const existing = this.currentUserState.circles.find(
        (c) => c.inviteCode.toUpperCase() === code,
      );
      const target = existing ?? joined;
      const nextCircles = existing
        ? this.currentUserState.circles
        : [...this.currentUserState.circles, joined];

      this.persistLocal({
        ...this.currentUserState,
        circles: nextCircles,
        activeCircleId: target.circleId,
        activeCircleName: target.name,
      });
      return target;
    }
    return joined;
  }

  async leaveCircle(circleId: string): Promise<UserProfile | null> {
    if (!this.currentUserState) return null;
    const targetId = circleId || this.currentUserState.activeCircleId;
    if (!targetId) return this.currentUserState;

    const nextCircles = sanitizeCirclesForFirestore(
      this.currentUserState.circles.filter((c) => c.circleId !== targetId),
    );
    const nextActive = nextCircles[0] ?? null;

    const { db, isConfigured } = getFirebaseServices();
    if (isConfigured && db && this.activeUid) {
      const uid = this.activeUid;

      try {
        await deleteDoc(doc(db, 'circles', targetId, 'members', uid));
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.DELETE,
          `circles/${targetId}/members/${uid}`,
        );
      }

      const circlePath = `circles/${targetId}`;
      try {
        const circleSnap = await getDoc(doc(db, 'circles', targetId));
        if (circleSnap.exists()) {
          const data = circleSnap.data() as {
            memberIds?: string[];
            ownerId?: string;
            inviteCode?: string;
          };
          const memberIds = Array.isArray(data.memberIds) ? data.memberIds : [];
          const remaining = memberIds.filter((id) => id !== uid);

          if (remaining.length === 0) {
            await deleteDoc(doc(db, 'circles', targetId));
            if (data.inviteCode) {
              try {
                await deleteDoc(doc(db, 'circleInvites', data.inviteCode));
              } catch {
                // Abaikan jika dokumen undangan sudah dihapus atau milik pemilik awal.
              }
            }
          } else if (remaining.length >= 1 && memberIds.includes(uid)) {
            const nextOwnerId =
              data.ownerId === uid ? remaining[0] : data.ownerId;
            await updateDoc(doc(db, 'circles', targetId), {
              memberIds: remaining,
              ...(nextOwnerId && nextOwnerId !== data.ownerId
                ? { ownerId: nextOwnerId }
                : {}),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, circlePath);
      }

      await this.persistUserPatch(uid, {
        circles: nextCircles,
        activeCircleId: nextActive?.circleId ?? '',
        activeCircleName: nextActive ? clampString(nextActive.name, 80) : '',
      });
    }

    const updatedProfile: UserProfile = {
      ...this.currentUserState,
      circles: nextCircles,
      activeCircleId: nextActive?.circleId ?? '',
      activeCircleName: nextActive?.name ?? '',
    };
    this.persistLocal(updatedProfile);
    return updatedProfile;
  }

  async addTrustedMember(member: TrustedCircleMember): Promise<void> {
    if (!this.currentUserState) return;
    this.persistLocal({
      ...this.currentUserState,
      trustedCircle: [...this.currentUserState.trustedCircle, member],
    });
  }

  async signOut(): Promise<void> {
    const { auth, isConfigured } = getFirebaseServices();
    if (this.userDocUnsub) {
      this.userDocUnsub();
      this.userDocUnsub = null;
    }
    this.activeUid = null;
    if (isConfigured && auth) {
      await firebaseSignOut(auth);
    }
    this.persistLocal(null);
  }
}

export const authService = new AuthService();

