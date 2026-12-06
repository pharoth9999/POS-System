import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import {
  ApiCookieSession,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { SetActiveDto } from '../../common/dto/set-active.dto.js';
import { Role } from '../../common/enums/role.enum.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto.js';
import { Category } from './entities/category.entity.js';
import { CategoriesService } from './categories.service.js';

@ApiTags('categories')
@ApiCookieSession()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly service: CategoriesService) {}

  @Get()
  @ApiPaginatedResponse(
    Category,
    'Active and inactive entries, sorted by Khmer name',
  )
  @ApiErrorResponses({ 400: 'Invalid list query' })
  list(@Query() query: PaginationQueryDto) {
    return this.service.findAll(query);
  }

  @Post()
  @Roles(Role.ADMIN)
  @ApiCreatedResponse({ type: Category })
  @ApiErrorResponses({ 400: 'Invalid body', 409: 'Name already exists' })
  create(@Body() dto: CreateCategoryDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOkResponse({ type: Category })
  @ApiErrorResponses({
    400: 'Invalid id or body',
    404: 'Unknown category',
    409: 'Name already exists',
  })
  update(@Param('id', ParseIdPipe) id: string, @Body() dto: UpdateCategoryDto) {
    return this.service.update(id, dto);
  }

  @Patch(':id/active')
  @Roles(Role.ADMIN)
  @ApiOkResponse({ type: Category })
  @ApiErrorResponses({
    400: 'Invalid id or active status',
    404: 'Unknown category',
  })
  setActive(@Param('id', ParseIdPipe) id: string, @Body() dto: SetActiveDto) {
    return this.service.update(id, dto);
  }
}
