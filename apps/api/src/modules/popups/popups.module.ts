import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Module, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags, PartialType } from '@nestjs/swagger';
import { type AdminPopup, POPUP_FREQUENCIES, POPUP_TARGETS, POPUP_TITLE_MAX, POPUP_URL_MAX, type PopupFrequency, type PopupInput, type PopupTarget } from '@tawsela/shared';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permission } from '../../common/decorators/permission.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { PopupsService } from './popups.service.js';

const IMAGE_PATH = /^\/uploads\/[A-Za-z0-9/_.-]+$/;

/** One pop-up; popupProblem checks how the parts fit together (400 POPUP_INVALID). */
export class PopupDto {
  @ApiProperty({ maxLength: POPUP_TITLE_MAX, example: 'النخيل × وصّل' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(POPUP_TITLE_MAX)
  title: string;

  @ApiProperty({ example: '/uploads/catalog/2b1c.jpg' })
  @Matches(IMAGE_PATH, { message: 'images must be a path from /v1/admin/uploads' })
  image: string;

  @ApiProperty({ enum: POPUP_TARGETS })
  @IsIn(POPUP_TARGETS)
  target: PopupTarget;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  storeId?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  productId?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: POPUP_URL_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(POPUP_URL_MAX)
  url?: string | null;

  @ApiProperty({ enum: POPUP_FREQUENCIES })
  @IsIn(POPUP_FREQUENCIES)
  frequency: PopupFrequency;

  @ApiProperty()
  @IsBoolean()
  active: boolean;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-12-20' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  startsOn?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-12-22' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  endsOn?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '17:00' })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  dailyFrom?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '03:00' })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  dailyTo?: string | null;

  @ApiProperty({ type: [Number], description: 'None: every zone' })
  @IsArray()
  @ArrayMaxSize(500)
  @IsInt({ each: true })
  zoneIds: number[];
}

export class UpdatePopupDto extends PartialType(PopupDto) {}

const toInput = (b: PopupDto): PopupInput => ({
  ...b,
  storeId: b.storeId ?? null,
  productId: b.productId ?? null,
  url: b.url ?? null,
  startsOn: b.startsOn ?? null,
  endsOn: b.endsOn ?? null,
  dailyFrom: b.dailyFrom ?? null,
  dailyTo: b.dailyTo ?? null,
});

/** Only the fields sent: a PATCH's missing ones are undefined and must not blank the saved ones. */
const sent = <T extends object>(body: T): Partial<T> => Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) as Partial<T>;

/** الشاشة الرئيسية › الإعلانات المنبثقة [Owner, 2026-12-20], with the home screen's permissions. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/popups')
export class AdminPopupsController {
  constructor(
    private readonly popups: PopupsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permission('home.read')
  list(): Promise<AdminPopup[]> {
    return this.popups.list();
  }

  @Post()
  @Permission('home.manage')
  @ApiOperation({ summary: 'A new pop-up; 400 POPUP_INVALID (its parts do not fit) or POPUP_TARGET (no such store or product)' })
  async create(@CurrentUser() me: AuthUser, @Body() body: PopupDto): Promise<AdminPopup> {
    const made = await this.popups.create(toInput(body));
    await this.audit.record(me.id, 'popup.create', { type: 'popup', id: made.id, name: made.title }, { ...body });
    return made;
  }

  @Patch(':id')
  @Permission('home.manage')
  async update(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() body: UpdatePopupDto): Promise<AdminPopup> {
    const change = sent(body) as Partial<PopupInput>;
    const saved = await this.popups.update(id, change);
    await this.audit.record(me.id, 'popup.update', { type: 'popup', id, name: saved.title }, change);
    return saved;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('home.manage')
  async remove(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<void> {
    const gone = await this.popups.remove(id);
    await this.audit.record(me.id, 'popup.delete', { type: 'popup', id, name: gone.title });
  }
}

@Module({ controllers: [AdminPopupsController], providers: [PopupsService], exports: [PopupsService] })
export class PopupsModule {}
