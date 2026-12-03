import { HttpStatus, Injectable } from '@nestjs/common';
import { type Address, type LatLng, type Zone, type ZoneCheck, type ZoneOption, zoneAt, zoneShapeError } from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import type { Tx } from '../catalog/catalog.repository.js';
import { AddressesRepository } from './addresses.repository.js';
import type { AddressRow, ZoneRow } from './addresses.schema.js';
import type { AddressDto, UpdateZoneDto, ZoneDto } from './dto/addresses.dto.js';

const notFound = (what: string) => new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `No ${what} has this id`);
const corners = (polygon: LatLng[]) => polygon.map(({ lat, lng }) => ({ lat, lng }));
const toZone = (row: ZoneRow): Zone => ({ id: row.id, name: row.name, polygon: row.polygon, active: row.active });

/** Refuses an outline with repeated corners, no area or crossing edges (review F20). */
function assertShape(polygon: LatLng[]): void {
  const problem = zoneShapeError(polygon);
  if (problem) throw new ApiException(HttpStatus.BAD_REQUEST, 'ZONE_SHAPE', `The outline cannot be used: ${problem}`);
}

function toAddress(row: AddressRow, zoneName: string): Address {
  const { id, type, building, apartment, floor, street, landmark, phone, lat, lng, isDefault, zoneId } = row;
  return { id, type, building, apartment, floor, street, landmark, phone, lat, lng, isDefault, zone: { id: zoneId, name: zoneName } };
}

/** Saved addresses and delivery zones (contract §8.9). */
@Injectable()
export class AddressesService {
  constructor(private readonly repo: AddressesRepository) {}

  // Zones (الإعدادات › المناطق)

  async listZones(): Promise<Zone[]> {
    return (await this.repo.listZones()).map(toZone);
  }

  /** "نوصلك فين؟" (L8 #17): the switched-on zones, by name only. */
  async activeZones(): Promise<ZoneOption[]> {
    return (await this.repo.listZones(true)).map((z) => ({ id: z.id, name: z.name }));
  }

  async createZone(body: ZoneDto): Promise<Zone> {
    assertShape(body.polygon);
    const id = await this.repo.createZone({ ...body, polygon: corners(body.polygon) });
    return toZone((await this.repo.findZone(id))!);
  }

  async updateZone(id: number, body: UpdateZoneDto): Promise<Zone> {
    if (body.polygon) assertShape(body.polygon);
    if (!(await this.repo.findZone(id))) throw notFound('zone');
    await this.repo.updateZone(id, { ...body, polygon: body.polygon && corners(body.polygon) });
    return toZone((await this.repo.findZone(id))!);
  }

  async assertZone(id: number): Promise<void> {
    if (!(await this.repo.findZone(id))) throw notFound('zone');
  }

  /** The switched-on zone a spot is in ("التوصيل متاح لهذا الموقع"); `tx` when the caller is in a transaction. */
  async check(spot: LatLng, tx?: Tx): Promise<ZoneCheck> {
    const zone = zoneAt(spot, await this.repo.listZones(true, tx));
    return { zone: zone ? { id: zone.id, name: zone.name } : null };
  }

  // Addresses

  async list(userId: number): Promise<Address[]> {
    return (await this.repo.listOf(userId)).map((row) => toAddress(row, row.zoneName));
  }

  /** Saves a new address (no id) or replaces one; refused when its spot is in no zone. */
  async save(userId: number, body: AddressDto, id?: number): Promise<Address> {
    if (id !== undefined && !(await this.repo.findOf(userId, id))) throw notFound('address');
    const { zone } = await this.check(body);
    if (!zone) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'OUT_OF_ZONE', 'Delivery is not available at this spot');
    const { isDefault, ...values } = body;
    // Checked again under the lock: a delete may have landed since (review F22).
    const saved = await this.repo.save(userId, id, { ...values, zoneId: zone.id }, isDefault);
    const address = saved === undefined ? undefined : (await this.list(userId)).find((a) => a.id === saved);
    if (!address) throw notFound('address');
    return address;
  }

  async delete(userId: number, id: number): Promise<void> {
    if (!(await this.repo.delete(userId, id))) throw notFound('address');
  }

  /** The customer's own address, for listing the stores that deliver to it. */
  async findOf(userId: number, id: number, tx?: Tx): Promise<AddressRow> {
    const row = await this.repo.findOf(userId, id, tx);
    if (!row) throw notFound('address');
    return row;
  }
}
