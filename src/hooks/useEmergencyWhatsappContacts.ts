import { useEffect, useState } from 'react';
import { whatsappContactsService } from '../services/whatsappContactsService';
import type { EmergencyWhatsappContact } from '../utils/whatsappContacts';

export function useEmergencyWhatsappContacts(): EmergencyWhatsappContact[] {
  const [contacts, setContacts] = useState<EmergencyWhatsappContact[]>(() =>
    whatsappContactsService.getContacts(),
  );

  useEffect(() => {
    return whatsappContactsService.subscribe((next) => {
      setContacts(next);
    });
  }, []);

  return contacts;
}
