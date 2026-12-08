import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ApiCookieSession,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { Role } from '../../common/enums/role.enum.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import type { AuthUser } from '../auth/auth.service.js';
import {
  MemberDetailResponseDto,
  MemberResponseDto,
} from './dto/member-response.dto.js';
import { CreateMemberDto, UpdateMemberDto } from './dto/member.dto.js';
import { MembersService } from './members.service.js';

@ApiTags('members')
@ApiCookieSession()
@Controller('members')
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  /** Any logged-in user: cashiers search members on the POS. */
  @Get()
  @ApiPaginatedResponse(
    MemberResponseDto,
    'Exact code or phone match first, then newest members.',
  )
  @ApiErrorResponses({ 400: 'Invalid list query' })
  list(@Query() query: PaginationQueryDto) {
    return this.membersService.findAll(query);
  }

  /** Member profile with level, recent sales, and recent debt payments. */
  @Get(':id')
  @ApiOkResponse({ type: MemberDetailResponseDto })
  @ApiErrorResponses({ 400: 'Invalid id', 404: 'Unknown member' })
  findOne(@Param('id', ParseIdPipe) id: string) {
    return this.membersService.findById(id);
  }

  /** Any logged-in user (admin or cashier) can register a new member. */
  @Post()
  @ApiCreatedResponse({ type: MemberResponseDto })
  @ApiErrorResponses({
    400: 'Invalid body',
    409: 'Phone number already registered',
  })
  create(
    @Req() request: Request & { user: AuthUser },
    @Body() dto: CreateMemberDto,
  ) {
    return this.membersService.create(dto, request.user.id);
  }

  /** Edit member name or phone (ADMIN only). */
  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOkResponse({ type: MemberResponseDto })
  @ApiErrorResponses({
    400: 'Invalid id or body, or empty body',
    404: 'Unknown member',
    409: 'Phone number already registered',
  })
  update(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.membersService.update(id, dto, request.user.id);
  }

  /** Soft-delete a member with no unpaid debt (ADMIN only). */
  @Delete(':id')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrorResponses({
    400: 'Invalid id',
    404: 'Unknown member',
    409: 'Member has unpaid debt and cannot be deleted',
  })
  remove(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.membersService.remove(id, request.user.id);
  }
}
