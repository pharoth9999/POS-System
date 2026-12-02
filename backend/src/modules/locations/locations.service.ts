import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { EntityManager, Repository } from 'typeorm';
import { Location, LocationType } from './entities/location.entity.js';

@Injectable()
export class LocationsService {
  constructor(
    @InjectRepository(Location)
    private readonly locationsRepo: Repository<Location>,
  ) {}

  findAll(): Promise<Location[]> {
    return this.locationsRepo.find({ order: { id: 'ASC' } });
  }

  /**
   * A location that can take stock in or out by hand: it exists, is active, and is
   * not the virtual IN_TRANSIT location (only transfers move stock there).
   */
  async getForStockChange(
    manager: EntityManager,
    id: string,
  ): Promise<Location> {
    const location = await manager.findOneBy(Location, { id });
    if (!location) throw new NotFoundException(`Location ${id} not found`);
    if (!location.isActive)
      throw new BadRequestException(`Location ${location.code} is inactive`);
    if (location.type === LocationType.TRANSIT) {
      throw new BadRequestException(
        'Stock in transit changes only through transfers',
      );
    }
    return location;
  }
}
