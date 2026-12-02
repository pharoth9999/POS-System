import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiCookieSession } from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { Role } from '../../common/enums/role.enum.js';
import { Location } from './entities/location.entity.js';
import { LocationsService } from './locations.service.js';

@ApiTags('locations')
@ApiCookieSession()
@Roles(Role.ADMIN)
@Controller('locations')
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  /** All locations, so clients can pick one for stock in/out and GET /stock. */
  @Get()
  @ApiOkResponse({ type: [Location], description: 'Sorted by id' })
  findAll() {
    return this.locationsService.findAll();
  }
}
