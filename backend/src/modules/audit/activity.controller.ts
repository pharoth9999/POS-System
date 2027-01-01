import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ApiCookieSession,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { Role } from '../../common/enums/role.enum.js';
import { AuditService } from './audit.service.js';
import { ActivityQueryDto } from './dto/activity-query.dto.js';
import { AuditEntryDto } from './dto/user-activity.dto.js';

@ApiTags('activity')
@ApiCookieSession()
@Roles(Role.ADMIN)
@Controller('activity')
export class ActivityController {
  constructor(private readonly audit: AuditService) {}

  /** What everyone did, newest first. One person's trail on its own: GET /users/:id/activity. */
  @Get()
  @ApiPaginatedResponse(
    AuditEntryDto,
    'Newest first. target is looked up now and may differ from the time of the entry.',
  )
  @ApiErrorResponses({ 400: 'Invalid userId, area, from, to, page or limit' })
  findAll(@Query() query: ActivityQueryDto) {
    return this.audit.findAll(query);
  }
}
