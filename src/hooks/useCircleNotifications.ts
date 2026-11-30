import { useEffect, useRef } from 'react';
import {
  isIncidentActive,
  type EmergencyIncident,
} from '../models/emergencyIncident';
import { isMemberLowBattery, type MemberLocation } from '../models/memberLocation';
import { notificationService } from '../services/notificationService';
import { formatMemberDisplayName } from '../utils/circleHelpers';

export interface UseCircleNotificationsParams {
  selfUserId: string;
  members: MemberLocation[];
  activeIncident: EmergencyIncident | null;
  /** Matikan seluruh notifikasi Circle (mis. saat pengguna menonaktifkan). */
  enabled?: boolean;
}

/**
 * Notifikasi sistem untuk kejadian di dalam Circle:
 * 1. anggota Circle memicu SOS,
 * 2. anggota baru bergabung,
 * 3. baterai anggota kritis (<15%).
 *
 * Semua notifikasi di-dedup agar satu kejadian tidak menghasilkan puluhan
 * notifikasi ketika Firestore mengirim snapshot berulang.
 */
export function useCircleNotifications({
  selfUserId,
  members,
  activeIncident,
  enabled = true,
}: UseCircleNotificationsParams): void {
  const hasSeededMembersRef = useRef(false);
  const knownMemberIdsRef = useRef<Set<string>>(new Set());
  const lowBatteryAlertedRef = useRef<Set<string>>(new Set());
  const lastCircleSosIdRef = useRef<string | null>(null);

  // Baseline "anggota baru" harus dimulai ulang saat akun berganti (login
  // ulang / ganti akun): tanpa reset, snapshot pertama untuk akun baru akan
  // dianggap "anggota yang baru bergabung" dan memicu notifikasi palsu. Efek
  // ini sengaja dideklarasikan PALING AWAL supaya berjalan sebelum efek
  // anggota-baru di bawah pada commit yang sama.
  useEffect(() => {
    hasSeededMembersRef.current = false;
    knownMemberIdsRef.current = new Set();
  }, [selfUserId]);

  // 1. Anggota baru bergabung.
  useEffect(() => {
    if (!enabled) return;
    const currentIds = new Set(members.map((member) => member.userId));

    // Snapshot pertama hanya dipakai sebagai baseline, bukan kejadian baru.
    if (!hasSeededMembersRef.current) {
      hasSeededMembersRef.current = true;
      knownMemberIdsRef.current = currentIds;
      return;
    }

    for (const member of members) {
      if (member.userId === selfUserId) continue;
      if (knownMemberIdsRef.current.has(member.userId)) continue;
      void notificationService.notify({
        kind: 'circle-member',
        title: 'Anggota Baru di Circle',
        body: `${formatMemberDisplayName(member, selfUserId)} bergabung ke Circle Anda.`,
        dedupeKey: `circle-member:${member.userId}`,
        dedupeWindowMs: 5 * 60_000,
      });
    }

    knownMemberIdsRef.current = currentIds;
  }, [enabled, members, selfUserId]);

  // 2. Baterai anggota kritis.
  useEffect(() => {
    if (!enabled) return;
    for (const member of members) {
      if (member.userId === selfUserId) continue;
      const isLow = isMemberLowBattery(member);
      const alreadyAlerted = lowBatteryAlertedRef.current.has(member.userId);

      if (isLow && !alreadyAlerted) {
        lowBatteryAlertedRef.current.add(member.userId);
        void notificationService.notify({
          kind: 'circle-battery',
          title: 'Baterai Anggota Circle Kritis',
          body: `${formatMemberDisplayName(member, selfUserId)} tersisa ${member.batteryLevel ?? '?'}%. Segera hubungi.`,
          dedupeKey: `circle-battery:${member.userId}`,
          dedupeWindowMs: 30 * 60_000,
        });
      } else if (!isLow) {
        // Pulih di atas ambang: izinkan peringatan lagi bila turun kembali.
        lowBatteryAlertedRef.current.delete(member.userId);
      }
    }
  }, [enabled, members, selfUserId]);

  // 3. SOS aktif dari anggota Circle (bukan diri sendiri).
  useEffect(() => {
    if (!enabled) return;
    if (!activeIncident || !isIncidentActive(activeIncident)) {
      lastCircleSosIdRef.current = null;
      return;
    }
    if (activeIncident.victimUserId === selfUserId) return;
    // Insiden berganti ke id berbeda (mis. setelah login ulang): mulai
    // penilaian dari nol supaya id yang tersisa dari konteks sebelumnya
    // tidak menekan/mencampur notifikasi insiden yang baru aktif.
    if (
      lastCircleSosIdRef.current !== null &&
      lastCircleSosIdRef.current !== activeIncident.incidentId
    ) {
      lastCircleSosIdRef.current = null;
    }
    if (lastCircleSosIdRef.current === activeIncident.incidentId) return;

    lastCircleSosIdRef.current = activeIncident.incidentId;
    void notificationService.notify({
      kind: 'circle-sos',
      title: 'SOS dari Circle Anda',
      body: `${activeIncident.victimName} mengaktifkan SOS. Buka aplikasi untuk melihat lokasi & Medical ID.`,
      dedupeKey: `circle-sos:${activeIncident.incidentId}`,
      dedupeWindowMs: 10 * 60_000,
      extra: { incidentId: activeIncident.incidentId },
    });
  }, [activeIncident, enabled, selfUserId]);
}
