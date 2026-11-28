import {
  MAX_EMERGENCY_WHATSAPP_CONTACTS,
  generateWhatsappContactId,
  normalizeIndonesianWhatsappNumber,
  validateWhatsappContactInput,
  type EmergencyWhatsappContact,
  type WhatsappContactInput,
} from '../utils/whatsappContacts';

const STORAGE_WA_CONTACTS_KEY = 'bantuwarga_whatsapp_contacts_v1';

type ContactsListener = (contacts: EmergencyWhatsappContact[]) => void;
type CloudPersister = (contacts: EmergencyWhatsappContact[]) => Promise<void>;

function sanitizeList(
  rawList: unknown,
): EmergencyWhatsappContact[] {
  if (!Array.isArray(rawList)) return [];
  const sanitized: EmergencyWhatsappContact[] = [];
  const seenPhones = new Set<string>();
  for (const item of rawList) {
    if (sanitized.length >= MAX_EMERGENCY_WHATSAPP_CONTACTS) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<EmergencyWhatsappContact>;
    const normalized = normalizeIndonesianWhatsappNumber(obj.phoneNumber ?? '');
    if (!normalized || seenPhones.has(normalized)) continue;
    seenPhones.add(normalized);
    sanitized.push({
      id:
        typeof obj.id === 'string' && obj.id.trim() !== ''
          ? obj.id.trim()
          : generateWhatsappContactId(sanitized.map((c) => c.id)),
      name: (obj.name ?? '').trim() || 'Kontak Darurat',
      relation: (obj.relation ?? '').trim() || 'Keluarga',
      phoneNumber: normalized,
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt.trim() !== ''
          ? obj.createdAt
          : new Date().toISOString(),
    });
  }
  return sanitized;
}

class WhatsappContactsService {
  private contactsState: EmergencyWhatsappContact[] = [];
  private listeners = new Set<ContactsListener>();
  private cloudPersister: CloudPersister | null = null;

  constructor() {
    this.contactsState = this.loadFromStorage();
  }

  private loadFromStorage(): EmergencyWhatsappContact[] {
    try {
      const raw = localStorage.getItem(STORAGE_WA_CONTACTS_KEY);
      if (!raw) return [];
      return sanitizeList(JSON.parse(raw));
    } catch {
      return [];
    }
  }

  private writeLocal(next: EmergencyWhatsappContact[]): void {
    this.contactsState = next;
    try {
      localStorage.setItem(STORAGE_WA_CONTACTS_KEY, JSON.stringify(next));
    } catch {
      // Abaikan jika localStorage tidak tersedia.
    }
    for (const listener of this.listeners) {
      listener(this.contactsState);
    }
  }

  private persist(next: EmergencyWhatsappContact[]): void {
    this.writeLocal(next);
    if (this.cloudPersister) {
      void this.cloudPersister(next).catch((err) => {
        console.error('Gagal menyinkronkan kontak WhatsApp ke Firestore:', err);
      });
    }
  }

  setCloudPersister(persister: CloudPersister | null): void {
    this.cloudPersister = persister;
  }

  replaceFromCloud(rawContacts: EmergencyWhatsappContact[] | undefined): void {
    const cleaned = sanitizeList(rawContacts ?? []);
    this.writeLocal(cleaned);
  }

  getContacts(): EmergencyWhatsappContact[] {
    return this.contactsState;
  }

  subscribe(listener: ContactsListener): () => void {
    this.listeners.add(listener);
    listener(this.contactsState);
    return () => {
      this.listeners.delete(listener);
    };
  }

  addContact(input: WhatsappContactInput): EmergencyWhatsappContact {
    const check = validateWhatsappContactInput(input, this.contactsState, null);
    if (!check.valid || !check.normalizedPhone) {
      throw new Error(check.error ?? 'Data kontak tidak valid.');
    }

    const created: EmergencyWhatsappContact = {
      id: generateWhatsappContactId(this.contactsState.map((c) => c.id)),
      name: input.name.trim(),
      relation: input.relation.trim() || 'Keluarga',
      phoneNumber: check.normalizedPhone,
      createdAt: new Date().toISOString(),
    };

    this.persist([...this.contactsState, created]);
    return created;
  }

  updateContact(
    id: string,
    input: WhatsappContactInput,
  ): EmergencyWhatsappContact {
    const check = validateWhatsappContactInput(input, this.contactsState, id);
    if (!check.valid || !check.normalizedPhone) {
      throw new Error(check.error ?? 'Data kontak tidak valid.');
    }

    let updatedContact: EmergencyWhatsappContact | null = null;
    const next = this.contactsState.map((c) => {
      if (c.id !== id) return c;
      updatedContact = {
        ...c,
        name: input.name.trim(),
        relation: input.relation.trim() || 'Keluarga',
        phoneNumber: check.normalizedPhone!,
      };
      return updatedContact;
    });

    if (!updatedContact) {
      throw new Error('Kontak yang akan diubah tidak ditemukan.');
    }

    this.persist(next);
    return updatedContact;
  }

  deleteContact(id: string): void {
    this.persist(this.contactsState.filter((c) => c.id !== id));
  }
}

export const whatsappContactsService = new WhatsappContactsService();
