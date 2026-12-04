import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiCookieSession } from '../../common/decorators/api-docs.decorator.js';
import { Location } from './entities/location.entity.js';
import { LocationsService } from './locations.service.js';

@ApiTags('locations')
@ApiCookieSession()
@Controller('locations')
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  /** All locations (any logged-in user), so clients can pick one for stock, transfers and GET /stock. */
  @Get()
  @ApiOkResponse({ type: [Location], description: 'Sorted by id' })
  findAll() {
    return this.locationsService.findAll();
  }
}
