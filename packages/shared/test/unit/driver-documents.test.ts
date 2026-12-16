import { describe, expect, it } from 'vitest';
import { DRIVER_DOCUMENT_KINDS, DRIVER_DOCUMENT_LABELS, missingDocuments } from '../../src/driver-documents.js';

describe('driver documents (item 14)', () => {
  it('has four: both sides of the ID card and of the licence, each with its Arabic name', () => {
    expect(DRIVER_DOCUMENT_KINDS).toEqual(['id_front', 'id_back', 'licence_front', 'licence_back']);
    expect(DRIVER_DOCUMENT_KINDS.map((k) => DRIVER_DOCUMENT_LABELS[k])).toEqual(['البطاقة (الوش)', 'البطاقة (الضهر)', 'الرخصة (الوش)', 'الرخصة (الضهر)']);
  });

  it('lists the missing ones in order', () => {
    expect(missingDocuments([])).toEqual(DRIVER_DOCUMENT_KINDS);
    expect(missingDocuments(['licence_back', 'id_front'])).toEqual(['id_back', 'licence_front']);
    expect(missingDocuments([...DRIVER_DOCUMENT_KINDS])).toEqual([]);
  });
});
