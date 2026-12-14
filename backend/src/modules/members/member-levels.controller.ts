import { Body, Controller, Get, Param, Patch, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ApiCookieSession,
  ApiErrorResponses,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { Role } from '../../common/enums/role.enum.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import type { AuthUser } from '../auth/auth.service.js';
import { UpdateMemberLevelDto } from './dto/member-level.dto.js';
import { MemberLevel } from './entities/member-level.entity.js';
import { MembersService } from './members.service.js';

@ApiTags('member-levels')
@ApiCookieSession()
@Controller('member-levels')
export class MemberLevelsController {
  constructor(private readonly membersService: MembersService) {}

  /** List member levels ordered by sortOrder. */
  @Get()
  @ApiOkResponse({ type: [MemberLevel] })
  list() {
    return this.membersService.listLevels();
  }

  /** Update a level's minTotalSpend threshold and recompute member levels (ADMIN only). */
  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOkResponse({ type: MemberLevel })
  @ApiErrorResponses({
    400: 'Invalid id, threshold amount, or tier order (Silver < Gold < Diamond)',
    404: 'Unknown member level',
  })
  update(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: UpdateMemberLevelDto,
  ) {
    return this.membersService.updateLevel(id, dto, request.user.id);
  }
}
