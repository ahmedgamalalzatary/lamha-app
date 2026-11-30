import { Controller, HttpCode, HttpStatus, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { cairoDay } from '@tawsela/shared';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { appOpens } from './activity.schema.js';

/** D1: the customer opened the app today (Cairo). Once a day is kept; repeats change nothing. */
@ApiTags('me')
@ApiBearerAuth()
@Roles('customer')
@Controller('me')
export class ActivityController {
  constructor(@InjectDb() private readonly db: Db) {}

  @Post('app-open')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'D1: the customer opened the app; one row per Cairo day' })
  async opened(@CurrentUser() me: AuthUser): Promise<void> {
    await this.db.insert(appOpens).ignore().values({ userId: me.id, day: cairoDay(new Date()) });
  }
}

@Module({ controllers: [ActivityController] })
export class ActivityModule {}
