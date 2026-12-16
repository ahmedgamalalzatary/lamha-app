import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CANCEL_NOTE_LIMIT,
  CANCEL_PARTIES,
  type CancelParty,
  COUPON,
  ORDER_STATUSES,
  type OrderStatus,
  PHARMACY_REQUEST_KINDS,
  PHARMACY_REQUEST_TEXT_LIMIT,
  type PharmacyRequestKind,
  REQUEST_IMAGE_PATTERN,
  REQUEST_PRICE_MAX,
  SEND_PRICE_MAX,
  SEND_SIZES,
  SEND_TEXT_MAX,
  SEND_TEXT_MIN,
  SEND_WHATS,
  type SendSize,
  type SendWhat,
  TIP_MAX,
} from '@tawsela/shared';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { LatLngDto } from '../../addresses/dto/addresses.dto.js';
import { toStoredPath } from '../../uploads/private-files.js';

/** A pharmacy request (contract §8.11): a photo from POST /v1/me/uploads, a text, or both. */
export class PharmacyRequestDto {
  @ApiProperty({ description: 'The pharmacy chosen in "اختر صيدلية"' })
  @IsInt()
  storeId: number;

  @ApiProperty({ enum: PHARMACY_REQUEST_KINDS })
  @IsIn(PHARMACY_REQUEST_KINDS)
  kind: PharmacyRequestKind;

  @ApiProperty({ type: String, nullable: true, example: '/uploads/requests/0f3c.jpg', description: 'The stored path, or the signed link the photo was shown as (S8 a)' })
  @Transform(toStoredPath)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(REQUEST_IMAGE_PATTERN)
  image: string | null;

  @ApiProperty({ maxLength: PHARMACY_REQUEST_TEXT_LIMIT, description: '"اكتب طلبك"; may be empty with a photo' })
  @IsString()
  @MaxLength(PHARMACY_REQUEST_TEXT_LIMIT)
  text: string;
}

/** POST /v1/me/checkout/quote */
export class CheckoutQuoteDto {
  @ApiPropertyOptional({ description: "The store's cart being paid for (one per store); or a pharmacy request" })
  @IsOptional()
  @IsInt()
  cartId?: number;

  @ApiPropertyOptional({ type: PharmacyRequestDto, description: 'A pharmacy request instead of a cart: no code or points, priced on accept' })
  @IsOptional()
  @ValidateNested()
  @Type(() => PharmacyRequestDto)
  request?: PharmacyRequestDto;

  @ApiPropertyOptional({ description: 'The saved address it goes to; required for a delivery' })
  @IsOptional()
  @IsInt()
  addressId?: number;

  @ApiPropertyOptional({ type: LatLngDto, description: 'The spot confirmed on the map, when it moved from the saved one' })
  @IsOptional()
  @ValidateNested()
  @Type(() => LatLngDto)
  location?: LatLngDto;

  @ApiPropertyOptional({ maxLength: COUPON.codeMaxLength, example: 'Black Friday', description: '"وفر على طلبك": a code, as typed; empty is none' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value))
  @IsString()
  @MaxLength(COUPON.codeMaxLength)
  couponCode?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: TIP_MAX, description: '"إكرامية للطيار" (L3 #8): whole ج.م, cash on top of the total; 422 CHECKOUT_TIP unless delivered by the app riders' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(TIP_MAX)
  tip?: number;
}

/** POST /v1/me/orders */
export class PlaceOrderDto extends CheckoutQuoteDto {
  @ApiProperty({ type: Number, nullable: true, description: 'A slot from the quote (minutes after midnight in Cairo), or null for now' })
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(2 * 1440)
  slot: number | null;

  @ApiProperty({ description: 'The total the customer saw' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  expectedTotal: number;

  @ApiPropertyOptional({ description: 'What "رصيد المحفظة" pays, as the customer saw it; 0 or left out: the wallet is off' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  expectedWalletPaid?: number;

  @ApiPropertyOptional({ description: 'The points "نقاطي" spends, as the customer saw it; 0 or left out: points are off' })
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedPointsSpent?: number;

  @ApiProperty({ format: 'uuid', description: 'One per tap of "تنفيذ الطلب"' })
  @IsUUID()
  requestId: string;
}

/** GET /v1/admin/orders */
export class AdminOrdersQuery {
  @ApiPropertyOptional({ enum: ORDER_STATUSES })
  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: OrderStatus;

  /** D14: one customer's orders (from نشاط العملاء). */
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  customerId?: number;

  /** A2: one order, from the admin bell's link. */
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  id?: number;
}

/** POST /v1/partner/orders/:id/:action */
export class PartnerStepDto {
  @ApiPropertyOptional({ description: '"قبول" of a pharmacy request: the items price the pharmacy sets (§8.11)' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(REQUEST_PRICE_MAX)
  price?: number;

  @ApiPropertyOptional({ description: '"قبول" of a prescription (S8 f): true once the pharmacy checked the prescription is valid and covers what it prices; 422 PRESCRIPTION_CHECK without' })
  @IsOptional()
  @IsBoolean()
  prescriptionChecked?: boolean;

  @ApiPropertyOptional({ description: '"رفض" (D1): a STORE_REJECT_REASONS code; 422 CANCEL_REASON for another, or "other" without a note. Builds before D1 send none' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  reason?: string;

  @ApiPropertyOptional({ description: 'What "other" was (200 characters at most)' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

/** POST /v1/me/orders/:id/cancel (D1). The reason is checked against its list: 422 CANCEL_REASON. */
export class CustomerCancelDto {
  @ApiProperty({ description: 'A CUSTOMER_CANCEL_REASONS code' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  reason: string;

  @ApiPropertyOptional({ description: 'What "other" was (200 characters at most)' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

/** POST /v1/admin/orders/:id/cancel (D1). */
export class AdminCancelDto extends CustomerCancelDto {
  @ApiProperty({ enum: CANCEL_PARTIES, description: 'Who is responsible' })
  @IsIn(CANCEL_PARTIES)
  party: CancelParty;
}

/** One place of "ابعت أي حاجة" (L7 #18): its zone and what the rider needs to find it. */
export class SendPlaceDto {
  @ApiProperty()
  @IsInt()
  zoneId: number;

  @ApiProperty({ minLength: SEND_TEXT_MIN, maxLength: SEND_TEXT_MAX, example: 'شارع الجيش، عمارة 12، الدور 3' })
  @IsString()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(SEND_TEXT_MIN)
  @MaxLength(SEND_TEXT_MAX)
  text: string;
}

/** POST /v1/me/send */
export class SendDto {
  @ApiProperty({ format: 'uuid', description: 'One per tap of "اطلب طيار"' })
  @IsUUID()
  requestId: string;

  @ApiProperty({ type: SendPlaceDto, description: '"هيستلم من"' })
  @ValidateNested()
  @Type(() => SendPlaceDto)
  from: SendPlaceDto;

  @ApiProperty({ type: SendPlaceDto, description: '"هيسلم في"' })
  @ValidateNested()
  @Type(() => SendPlaceDto)
  to: SendPlaceDto;

  @ApiProperty({ enum: SEND_WHATS })
  @IsIn(SEND_WHATS)
  what: SendWhat;

  @ApiProperty({ enum: SEND_SIZES })
  @IsIn(SEND_SIZES)
  size: SendSize;

  @ApiProperty({ description: 'The total the customer saw' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  expectedTotal: number;
}

/** PUT /v1/admin/send-prices: one pair's price, either way round; null takes it off. */
export class SendPriceDto {
  @ApiProperty()
  @IsInt()
  zoneA: number;

  @ApiProperty()
  @IsInt()
  zoneB: number;

  @ApiProperty({ type: Number, nullable: true, maximum: SEND_PRICE_MAX })
  @ValidateIf((_, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(SEND_PRICE_MAX)
  price: number | null;
}

/** POST /v1/admin/orders/:id/status (C2): any status, with a note kept with the event. */
export class OrderStatusDto {
  @ApiProperty({ enum: ORDER_STATUSES })
  @IsIn(ORDER_STATUSES)
  status: OrderStatus;

  @ApiPropertyOptional({ maxLength: CANCEL_NOTE_LIMIT })
  @IsOptional()
  @IsString()
  @MaxLength(CANCEL_NOTE_LIMIT)
  note?: string;
}
