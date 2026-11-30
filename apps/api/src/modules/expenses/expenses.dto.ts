import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EXPENSE_AMOUNT_MAX, EXPENSE_CATEGORY_NAME_LIMIT, EXPENSE_NOTES_LIMIT } from '@tawsela/shared';
import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateBy } from 'class-validator';
import { ReportPeriodQuery } from '../reports/report-query.dto.js';

const NotBlank = () =>
  ValidateBy({ name: 'notBlank', validator: { validate: (v: unknown) => typeof v === 'string' && v.trim() !== '', defaultMessage: () => '$property must not be empty' } });

/** A path the upload route returned: "/uploads/…". */
const IMAGE_PATH = /^\/uploads\/[A-Za-z0-9/_.-]+$/;

/** POST and PUT /v1/admin/expense-categories. */
export class ExpenseCategoryDto {
  @ApiProperty({ maxLength: EXPENSE_CATEGORY_NAME_LIMIT, example: 'إيجار' })
  @IsString()
  @NotBlank()
  @MaxLength(EXPENSE_CATEGORY_NAME_LIMIT + 20)
  name: string;
}

/** POST and PUT /v1/admin/expenses. */
export class ExpenseDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  categoryId: number;

  @ApiProperty({ example: 1500 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(EXPENSE_AMOUNT_MAX)
  amount: number;

  @ApiProperty({ example: '2026-11-15', description: 'The Cairo day it was spent; not after today' })
  @IsString()
  @MaxLength(10)
  day: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  zoneId?: number | null;

  @ApiPropertyOptional({ maxLength: EXPENSE_NOTES_LIMIT })
  @IsOptional()
  @IsString()
  @MaxLength(EXPENSE_NOTES_LIMIT + 20)
  notes?: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '/uploads/catalog/2b1c.jpg' })
  @IsOptional()
  @Matches(IMAGE_PATH, { message: 'receipt must be a path from /v1/admin/uploads' })
  receipt?: string | null;
}

/** GET /v1/admin/expenses: the period and maybe one category. */
export class ExpensesQuery extends ReportPeriodQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId?: number;
}
