import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import { DRIVER_DOCUMENT_KINDS, type DriverDocument, type DriverDocumentKind } from '@tawsela/shared';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { nameOf } from '../audit/audit.service.js';
import { signedFile } from '../uploads/private-files.js';
import { UploadsService } from '../uploads/uploads.service.js';
import { users } from '../users/users.schema.js';
import { driverDocuments } from './drivers.schema.js';

const notFound = () => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No delivery man has this id');

/** A kind from the route: one of the four, or 400. */
export function documentKind(value: string): DriverDocumentKind {
  if (!(DRIVER_DOCUMENT_KINDS as readonly string[]).includes(value)) throw new BadRequestException(`kind must be one of ${DRIVER_DOCUMENT_KINDS.join(', ')}`);
  return value as DriverDocumentKind;
}

/**
 * مستندات المندوب (item 14): four private photos per delivery man (the ID card's and the licence's
 * two sides), kept under /uploads/requests and shown only as signed links. Not required to work: the
 * list only flags the missing ones. They go with his account.
 */
@Injectable()
export class DriverDocumentsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly uploads: UploadsService,
  ) {}

  async list(driverId: number): Promise<DriverDocument[]> {
    await this.driverOrThrow(driverId);
    const rows = await this.db
      .select({ doc: driverDocuments, by: { firstName: users.firstName, lastName: users.lastName } })
      .from(driverDocuments)
      .leftJoin(users, eq(users.id, driverDocuments.uploadedById))
      .where(eq(driverDocuments.driverId, driverId))
      .orderBy(asc(driverDocuments.kind));
    return rows
      .map((r) => toDocument(r.doc, r.by))
      .sort((a, b) => DRIVER_DOCUMENT_KINDS.indexOf(a.kind) - DRIVER_DOCUMENT_KINDS.indexOf(b.kind));
  }

  /** Saves the photo as private and puts it in its kind's place; the one it replaces is deleted. */
  async put(adminId: number, driverId: number, kind: DriverDocumentKind, image: Buffer): Promise<DriverDocument> {
    await this.driverOrThrow(driverId);
    const { url: path } = await this.uploads.saveImage(image, 'requests');
    const [old] = await this.db.select().from(driverDocuments).where(and(eq(driverDocuments.driverId, driverId), eq(driverDocuments.kind, kind)));
    const uploadedAt = new Date();
    await this.db
      .insert(driverDocuments)
      .values({ driverId, kind, path, uploadedById: adminId, uploadedAt })
      .onDuplicateKeyUpdate({ set: { path, uploadedById: adminId, uploadedAt } });
    if (old && old.path !== path) await this.uploads.remove(old.path);
    return (await this.list(driverId)).find((d) => d.kind === kind)!;
  }

  async remove(driverId: number, kind: DriverDocumentKind): Promise<void> {
    await this.driverOrThrow(driverId);
    const [old] = await this.db.select().from(driverDocuments).where(and(eq(driverDocuments.driverId, driverId), eq(driverDocuments.kind, kind)));
    if (!old) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'This document was not uploaded');
    await this.db.delete(driverDocuments).where(and(eq(driverDocuments.driverId, driverId), eq(driverDocuments.kind, kind)));
    await this.uploads.remove(old.path);
  }

  /** With his account (store review S8 b: nothing of him is kept): rows and files. */
  async removeAll(driverId: number): Promise<void> {
    const rows = await this.db.select({ path: driverDocuments.path }).from(driverDocuments).where(eq(driverDocuments.driverId, driverId));
    await this.db.delete(driverDocuments).where(eq(driverDocuments.driverId, driverId));
    for (const r of rows) await this.uploads.remove(r.path);
  }

  private async driverOrThrow(id: number): Promise<void> {
    const [row] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, id), eq(users.role, 'driver'), isNull(users.deletedAt)));
    if (!row) throw notFound();
  }
}

function toDocument(row: typeof driverDocuments.$inferSelect, by: { firstName: string | null; lastName: string | null } | null): DriverDocument {
  return {
    kind: row.kind,
    url: signedFile(row.path),
    uploadedAt: row.uploadedAt.toISOString(),
    uploadedBy: by?.firstName != null ? nameOf({ firstName: by.firstName, lastName: by.lastName ?? '' }) : '',
  };
}
