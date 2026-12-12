import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { Role } from '../../common/enums/role.enum.js';
import { AuditEntryDto, UserActivityQueryDto } from '../audit/dto/user-activity.dto.js';
import type { AuthUser } from '../auth/auth.service.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ResetUserPasswordDto } from './dto/reset-user-password.dto.js';
import { SetUserActiveDto } from './dto/set-user-active.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('users')
@Roles(Role.ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  create(@Req() request: Request & { user: AuthUser }, @Body() dto: CreateUserDto) {
    return this.usersService.create(dto, request.user.id);
  }

  @Get()
  findAll(@Query() query: PaginationQueryDto) {
    return this.usersService.findAll(query);
  }

  /** What the user did (direction=by, the default) or what was done to their account (on), newest first. */
  @Get(':id/activity')
  @ApiPaginatedResponse(AuditEntryDto, 'Newest first. target is looked up now and may differ from the time of the entry.')
  @ApiErrorResponses({ 400: 'Invalid id, direction, area, from, page or limit', 404: 'No such user' })
  activity(@Param('id', ParseIdPipe) id: string, @Query() query: UserActivityQueryDto) {
    return this.usersService.activity(id, query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIdPipe) id: string) {
    return this.usersService.findById(id);
  }

  @Patch(':id')
  update(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.update(id, dto, request.user.id);
  }

  @Patch(':id/active')
  setActive(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: SetUserActiveDto,
  ) {
    return this.usersService.setActive(id, dto.isActive, request.user.id);
  }

  @Post(':id/reset-password')
  async resetPassword(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: ResetUserPasswordDto,
  ) {
    await this.usersService.resetPassword(id, dto.newPassword, request.user.id);
    return { success: true };
  }

  @Delete(':id')
  async remove(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
  ) {
    await this.usersService.remove(id, request.user.id);
    return { success: true };
  }
}
