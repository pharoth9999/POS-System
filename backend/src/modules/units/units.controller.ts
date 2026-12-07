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
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  ApiCookieSession,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { CatalogQueryDto } from '../../common/dto/catalog-query.dto.js';
import { SetActiveDto } from '../../common/dto/set-active.dto.js';
import { Role } from '../../common/enums/role.enum.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import {
  CreateUnitDto,
  UnitListItemDto,
  UpdateUnitDto,
} from './dto/unit.dto.js';
import { Unit } from './entities/unit.entity.js';
import { UnitsService } from './units.service.js';

@ApiTags('units')
@ApiCookieSession()
@Controller('units')
export class UnitsController {
  constructor(private readonly service: UnitsService) {}

  @Get()
  @ApiPaginatedResponse(
    UnitListItemDto,
    'Active and inactive entries, sorted by Khmer name',
  )
  @ApiErrorResponses({ 400: 'Invalid list query' })
  list(@Query() query: CatalogQueryDto) {
    return this.service.findAll(query);
  }

  @Post()
  @Roles(Role.ADMIN)
  @ApiCreatedResponse({ type: Unit })
  @ApiErrorResponses({ 400: 'Invalid body', 409: 'Name already exists' })
  create(@Body() dto: CreateUnitDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOkResponse({ type: Unit })
  @ApiErrorResponses({
    400: 'Invalid id or body',
    404: 'Unknown unit',
    409: 'Name already exists',
  })
  update(@Param('id', ParseIdPipe) id: string, @Body() dto: UpdateUnitDto) {
    return this.service.update(id, dto);
  }

  @Patch(':id/active')
  @Roles(Role.ADMIN)
  @ApiOkResponse({ type: Unit })
  @ApiErrorResponses({
    400: 'Invalid id or active status',
    404: 'Unknown unit',
  })
  setActive(@Param('id', ParseIdPipe) id: string, @Body() dto: SetActiveDto) {
    return this.service.update(id, dto);
  }

  /** Delete an unused unit. One that any product uses (409) can only be deactivated. */
  @Delete(':id')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrorResponses({
    400: 'Invalid id',
    404: 'Unknown unit',
    409: 'Used by products (the message gives the count): deactivate it instead',
  })
  remove(@Param('id', ParseIdPipe) id: string) {
    return this.service.remove(id);
  }
}
