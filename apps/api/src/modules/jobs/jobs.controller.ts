import { Controller, Get, HttpStatus, Inject, Param, ParseIntPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { allows, type JobProgress } from '@tawsela/shared';
import { ApiException } from '../../common/api-exception.js';
import { type AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Permission } from '../../common/decorators/permission.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UsersRepository } from '../users/users.repository.js';
import { JOB_STORE } from './jobs.tokens.js';
import type { JobStore } from '@tawsela/jobs';

/** The key each job type's progress needs; any other type is not ours to show. */
const KEY_OF: Record<string, 'campaigns.read' | 'outreach.send'> = { campaign: 'campaigns.read', outreach: 'outreach.send' };

/** A background job's progress, for the dashboard's poll after a send. */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/jobs')
export class JobsController {
  constructor(
    @Inject(JOB_STORE) private readonly store: JobStore,
    private readonly users: UsersRepository,
  ) {}

  @Get(':id')
  @ApiOperation({ summary: 'A send job: its state and how many customers it has done' })
  @Permission('campaigns.read', 'outreach.send')
  async get(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<JobProgress> {
    const job = await this.store.get(id);
    const key = job ? KEY_OF[job.type] : undefined;
    if (!job || !key) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'No job has this id');
    if (!me.owner && !allows({ owner: false, keys: await this.users.permissionsOf(me.id) }, [key])) {
      throw new ApiException(HttpStatus.FORBIDDEN, 'NO_PERMISSION', 'This account has no permission for this');
    }
    return job;
  }
}
