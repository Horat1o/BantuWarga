export const MAX_EMERGENCY_WHATSAPP_CONTACTS = 7;

export interface EmergencyWhatsappContact {
  id: string;
  name: string;
  relation: string;
  phoneNumber: string;
  createdAt: string;
}

export interface WhatsappContactInput {
  name: string;
  relation: string;
  phoneNumber: string;
}

export interface WhatsappContactValidationResult {
  valid: boolean;
  error: string | null;
  normalizedPhone: string | null;
}

/**
 * Menormalisasi nomor HP Indonesia menjadi format internasional WA (`628...`)
 * tanpa tanda `+`, spasi, atau tanda hubung.
 * Mengembalikan `null` jika nomor tidak valid.
 */
export function normalizeIndonesianWhatsappNumber(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  let normalized = digits;
  if (normalized.startsWith('0062')) {
    normalized = `62${normalized.slice(4)}`;
  } else if (normalized.startsWith('620')) {
    normalized = `62${normalized.slice(3)}`;
  } else if (normalized.startsWith('0')) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith('8')) {
    normalized = `62${normalized}`;
  }

  // Wajib berawalan 628... (seluler/WA Indonesia) atau kode area 62[1-9]... panjang 10-15 digit
  if (!/^62[1-9][0-9]{7,13}$/.test(normalized)) {
    return null;
  }

  return normalized;
}

export function formatWhatsappDisplayNumber(normalizedPhone: string): string {
  const digits = normalizedPhone.replace(/\D/g, '');
  if (!digits.startsWith('62') || digits.length < 6) {
    return normalizedPhone;
  }
  const rest = digits.slice(2);
  const part1 = rest.slice(0, 3);
  const part2 = rest.slice(3, 7);
  const part3 = rest.slice(7);
  return ['+62', [part1, part2, part3].filter(Boolean).join('-')].join(' ');
}

export function validateWhatsappContactInput(
  input: WhatsappContactInput,
  existingContacts: EmergencyWhatsappContact[],
  editingId?: string | null,
): WhatsappContactValidationResult {
  if (!editingId && existingContacts.length >= MAX_EMERGENCY_WHATSAPP_CONTACTS) {
    return {
      valid: false,
      error: `Maksimal ${MAX_EMERGENCY_WHATSAPP_CONTACTS} kontak WhatsApp darurat sudah tercapai.`,
      normalizedPhone: null,
    };
  }

  if (input.name.trim().length < 2) {
    return {
      valid: false,
      error: 'Nama kontak minimal 2 karakter.',
      normalizedPhone: null,
    };
  }

  const normalizedPhone = normalizeIndonesianWhatsappNumber(input.phoneNumber);
  if (!normalizedPhone) {
    return {
      valid: false,
      error:
        'Nomor WhatsApp tidak valid. Gunakan format Indonesia (contoh: 081234567890 atau +6281234567890).',
      normalizedPhone: null,
    };
  }

  const duplicate = existingContacts.some(
    (c) => c.id !== editingId && c.phoneNumber === normalizedPhone,
  );
  if (duplicate) {
    return {
      valid: false,
      error: 'Nomor WhatsApp ini sudah terdaftar di daftar darurat.',
      normalizedPhone: null,
    };
  }

  return {
    valid: true,
    error: null,
    normalizedPhone,
  };
}

export function canAddWhatsappContact(
  contacts: EmergencyWhatsappContact[],
): boolean {
  return contacts.length < MAX_EMERGENCY_WHATSAPP_CONTACTS;
}

export function buildWhatsappSosLink(
  phoneNumber: string,
  message: string,
): string {
  const normalized =
    normalizeIndonesianWhatsappNumber(phoneNumber) ??
    phoneNumber.replace(/\D/g, '');
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function pickNextUnsentContact(
  contacts: EmergencyWhatsappContact[],
  sentIds: ReadonlySet<string>,
): EmergencyWhatsappContact | null {
  return contacts.find((c) => !sentIds.has(c.id)) ?? null;
}

export function generateWhatsappContactId(
  existingIds: Iterable<string>,
): string {
  const existing = new Set(existingIds);
  for (let i = 0; i < 5; i += 1) {
    const token =
      typeof globalThis.crypto !== 'undefined' &&
      typeof globalThis.crypto.randomUUID === 'function'
        ? globalThis.crypto.randomUUID().slice(0, 8)
        : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const candidate = `wa-${token}`;
    if (!existing.has(candidate)) {
      return candidate;
    }
  }
  return `wa-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}
