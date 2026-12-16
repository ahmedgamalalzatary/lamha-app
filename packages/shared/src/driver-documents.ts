// مستندات المندوب (item 14): four private photos per delivery man, for the records; admins only.

/** Both sides of the national ID card and of the driving licence. */
export const DRIVER_DOCUMENT_KINDS = ['id_front', 'id_back', 'licence_front', 'licence_back'] as const;
export type DriverDocumentKind = (typeof DRIVER_DOCUMENT_KINDS)[number];

export const DRIVER_DOCUMENT_LABELS: Record<DriverDocumentKind, string> = {
  id_front: 'البطاقة (الوش)',
  id_back: 'البطاقة (الضهر)',
  licence_front: 'الرخصة (الوش)',
  licence_back: 'الرخصة (الضهر)',
};

/** One saved document: a signed link that opens for a short while (never a public path). */
export interface DriverDocument {
  kind: DriverDocumentKind;
  url: string;
  uploadedAt: string;
  /** The admin who uploaded it. */
  uploadedBy: string;
}

/** The kinds not uploaded yet, in order. Not required to work [Owner]: the list only flags them. */
export const missingDocuments = (have: readonly DriverDocumentKind[]): DriverDocumentKind[] => DRIVER_DOCUMENT_KINDS.filter((k) => !have.includes(k));
