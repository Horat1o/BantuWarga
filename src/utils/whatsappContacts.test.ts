import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_EMERGENCY_WHATSAPP_CONTACTS,
  buildWhatsappSosLink,
  canAddWhatsappContact,
  formatWhatsappDisplayNumber,
  normalizeIndonesianWhatsappNumber,
  pickNextUnsentContact,
  validateWhatsappContactInput,
  type EmergencyWhatsappContact,
} from './whatsappContacts';

function makeContact(idx: number): EmergencyWhatsappContact {
  return {
    id: `wa-${idx}`,
    name: `Kontak ${idx}`,
    relation: 'Keluarga',
    phoneNumber: `62812000000${idx}`,
    createdAt: '2026-11-26T00:00:00.000Z',
  };
}

describe('whatsappContacts', () => {
  it('normalizes Indonesian phone formats to 628... and rejects invalid inputs', () => {
    assert.equal(
      normalizeIndonesianWhatsappNumber('0812-3456-7890'),
      '6281234567890',
    );
    assert.equal(
      normalizeIndonesianWhatsappNumber('+62 812 3456 7890'),
      '6281234567890',
    );
    assert.equal(
      normalizeIndonesianWhatsappNumber('0062 8112233445'),
      '628112233445',
    );
    assert.equal(
      normalizeIndonesianWhatsappNumber('+62081398765432'),
      '6281398765432',
    );
    assert.equal(
      normalizeIndonesianWhatsappNumber('81223456789'),
      '6281223456789',
    );
    assert.equal(normalizeIndonesianWhatsappNumber('0812'), null);
    assert.equal(normalizeIndonesianWhatsappNumber('abc'), null);
    assert.equal(normalizeIndonesianWhatsappNumber(''), null);
  });

  it('formats normalized WhatsApp number for display', () => {
    assert.equal(
      formatWhatsappDisplayNumber('6281234567890'),
      '+62 812-3456-7890',
    );
  });

  it('enforces max 7 contacts, duplicate prevention, and editing at capacity', () => {
    const sevenContacts = Array.from(
      { length: MAX_EMERGENCY_WHATSAPP_CONTACTS },
      (_, i) => makeContact(i + 1),
    );
    assert.equal(canAddWhatsappContact(sevenContacts), false);
    assert.equal(canAddWhatsappContact(sevenContacts.slice(0, 6)), true);

    const addWhenFull = validateWhatsappContactInput(
      { name: 'Kontak 8', relation: 'Tetangga', phoneNumber: '081299998888' },
      sevenContacts,
      null,
    );
    assert.equal(addWhenFull.valid, false);
    assert.ok(addWhenFull.error?.includes('7'));

    const editExistingWhenFull = validateWhatsappContactInput(
      { name: 'Ibu Sari', relation: 'Keluarga', phoneNumber: '08120000001' },
      sevenContacts,
      'wa-1',
    );
    assert.equal(editExistingWhenFull.valid, true);
    assert.equal(editExistingWhenFull.normalizedPhone, '628120000001');

    const duplicate = validateWhatsappContactInput(
      { name: 'Duplikat', relation: 'Ketua RT', phoneNumber: '08120000002' },
      sevenContacts,
      'wa-1',
    );
    assert.equal(duplicate.valid, false);
  });

  it('builds wa.me link with normalized phone and encoded SOS message', () => {
    const url = buildWhatsappSosLink('0812-2345-6789', 'SOS! Butuh bantuan');
    assert.equal(
      url,
      'https://wa.me/6281223456789?text=SOS!%20Butuh%20bantuan',
    );
  });

  it('picks next unsent contact sequentially for batch sending', () => {
    const list = [makeContact(1), makeContact(2), makeContact(3)];
    assert.equal(pickNextUnsentContact(list, new Set())?.id, 'wa-1');
    assert.equal(pickNextUnsentContact(list, new Set(['wa-1']))?.id, 'wa-2');
    assert.equal(
      pickNextUnsentContact(list, new Set(['wa-1', 'wa-2']))?.id,
      'wa-3',
    );
    assert.equal(
      pickNextUnsentContact(list, new Set(['wa-1', 'wa-2', 'wa-3'])),
      null,
    );
  });
});
