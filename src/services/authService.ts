import type { MedicalId } from '../models/medicalId';
import {
  DEFAULT_SAFETY_PREFERENCES,
  type SafetyPreferences,
  type TrustedCircleGroup,
  type TrustedCircleMember,
  type UserProfile,
} from '../models/userProfile';

const STORAGE_USER_KEY = 'bantuwarga_user_profile_v1';

type UserListener = (user: UserProfile | null) => void;

function createDefaultProfile(params: {
  fullName: string;
  phoneNumber: string;
  email: string;
  avatarPath?: string;
}): UserProfile {
  const defaultCircles: TrustedCircleGroup[] = [
    {
      circleId: 'circle-utama',
      name: 'Circle Utama',
      inviteCode: 'BW-4821',
    },
    {
      circleId: 'circle-keluarga',
      name: 'Keluarga Inti',
      inviteCode: 'BW-9104',
    },
  ];

  return {
    userId: 'user-01',
    fullName: params.fullName,
    phoneNumber: params.phoneNumber,
    email: params.email,
    avatarPath: params.avatarPath,
    isPhoneVerified: true,
    isEmailVerified: true,
    activeCircleId: defaultCircles[0].circleId,
    activeCircleName: defaultCircles[0].name,
    circles: defaultCircles,
    medicalId: {
      bloodType: 'O+',
      allergies: 'Alergi Penisilin',
      medicalConditions: 'Asma ringan',
      medications: 'Inhaler Salbutamol (darurat)',
      emergencyContactName: 'Ibu Sari (Keluarga)',
      emergencyContactPhone: '+6281122334455',
      notes: 'Kontak keluarga aktif 24 jam',
    },
    trustedCircle: [
      {
        userId: 'user-02',
        name: 'Nadia Kusuma',
        relation: 'Teman Dekat',
        phoneNumber: '+6281398765432',
        canViewLocation24x7: true,
      },
      {
        userId: 'user-03',
        name: 'Bagas Wijaya',
        relation: 'Keluarga / Kakak',
        phoneNumber: '+6281577889900',
        canViewLocation24x7: true,
      },
      {
        userId: 'user-04',
        name: 'Tania Putri',
        relation: 'Sahabat',
        phoneNumber: '+6281766554433',
        canViewLocation24x7: true,
      },
    ],
    preferences: { ...DEFAULT_SAFETY_PREFERENCES },
  };
}

class LocalAuthService {
  private currentUserState: UserProfile | null = null;
  private listeners = new Set<UserListener>();

  constructor() {
    this.currentUserState = this.loadFromStorage();
  }

  private loadFromStorage(): UserProfile | null {
    try {
      const raw = localStorage.getItem(STORAGE_USER_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as UserProfile;
    } catch {
      return null;
    }
  }

  private persist(user: UserProfile | null): void {
    this.currentUserState = user;
    try {
      if (user) {
        localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user));
      } else {
        localStorage.removeItem(STORAGE_USER_KEY);
      }
    } catch {
      // Abaikan jika penyimpanan browser penuh atau diblokir.
    }
    for (const listener of this.listeners) {
      listener(this.currentUserState);
    }
  }

  get currentUser(): UserProfile | null {
    return this.currentUserState;
  }

  subscribe(listener: UserListener): () => void {
    this.listeners.add(listener);
    listener(this.currentUserState);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async requestOtp(_params: { phoneNumber: string; email: string }): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  async verifyOtpAndSignIn(params: {
    fullName: string;
    phoneNumber: string;
    email: string;
    otpCode: string;
    avatarPath?: string;
  }): Promise<UserProfile> {
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (params.otpCode.trim().length < 4) {
      throw new Error('Kode OTP minimal 4 digit (contoh uji: 123456).');
    }

    const existing = this.currentUserState;
    const nextProfile = existing
      ? {
          ...existing,
          fullName:
            params.fullName.trim() === ''
              ? existing.fullName
              : params.fullName.trim(),
          phoneNumber:
            params.phoneNumber.trim() === ''
              ? existing.phoneNumber
              : params.phoneNumber.trim(),
          email:
            params.email.trim() === '' ? existing.email : params.email.trim(),
          avatarPath: params.avatarPath ?? existing.avatarPath,
          isPhoneVerified: true,
          isEmailVerified: true,
        }
      : createDefaultProfile({
          fullName:
            params.fullName.trim() === ''
              ? 'Pengguna BantuWarga'
              : params.fullName.trim(),
          phoneNumber: params.phoneNumber.trim(),
          email: params.email.trim(),
          avatarPath: params.avatarPath,
        });

    this.persist(nextProfile);
    return nextProfile;
  }

  async updateAvatarPath(avatarPath: string | undefined): Promise<void> {
    if (!this.currentUserState) return;
    this.persist({ ...this.currentUserState, avatarPath });
  }

  async updateMedicalId(medicalId: MedicalId): Promise<void> {
    if (!this.currentUserState) return;
    this.persist({ ...this.currentUserState, medicalId });
  }

  async updatePreferences(preferences: SafetyPreferences): Promise<void> {
    if (!this.currentUserState) return;
    this.persist({ ...this.currentUserState, preferences });
  }

  async incrementSosCountToday(): Promise<void> {
    if (!this.currentUserState) return;
    const prefs = this.currentUserState.preferences;
    this.persist({
      ...this.currentUserState,
      preferences: {
        ...prefs,
        sosTriggeredToday: prefs.sosTriggeredToday + 1,
      },
    });
  }

  async switchActiveCircle(circleId: string): Promise<void> {
    if (!this.currentUserState) return;
    const found =
      this.currentUserState.circles.find((c) => c.circleId === circleId) ??
      this.currentUserState.circles[0];
    this.persist({
      ...this.currentUserState,
      activeCircleId: found.circleId,
      activeCircleName: found.name,
    });
  }

  async createCircle(name: string): Promise<TrustedCircleGroup> {
    const code = `BW-${1000 + Math.floor(Math.random() * 8999)}`;
    const created: TrustedCircleGroup = {
      circleId: `circle-${Date.now()}`,
      name: name.trim() === '' ? 'Circle Baru' : name.trim(),
      inviteCode: code,
    };

    if (this.currentUserState) {
      this.persist({
        ...this.currentUserState,
        circles: [...this.currentUserState.circles, created],
        activeCircleId: created.circleId,
        activeCircleName: created.name,
      });
    }
    return created;
  }

  async joinCircleByCode(inviteCode: string): Promise<TrustedCircleGroup> {
    const normalized = inviteCode.trim().toUpperCase();
    const code = normalized === '' ? 'BW-0000' : normalized;
    const joined: TrustedCircleGroup = {
      circleId: `circle-join-${code.toLowerCase()}`,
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

      this.persist({
        ...this.currentUserState,
        circles: nextCircles,
        activeCircleId: target.circleId,
        activeCircleName: target.name,
      });
      return target;
    }
    return joined;
  }

  async addTrustedMember(member: TrustedCircleMember): Promise<void> {
    if (!this.currentUserState) return;
    this.persist({
      ...this.currentUserState,
      trustedCircle: [...this.currentUserState.trustedCircle, member],
    });
  }

  async signOut(): Promise<void> {
    this.persist(null);
  }
}

export const authService = new LocalAuthService();
