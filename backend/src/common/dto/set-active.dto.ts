import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean } from 'class-validator';

export class SetActiveDto {
  @ApiProperty()
  @Transform(({ obj }: { obj: { isActive: unknown } }) => obj.isActive)
  @IsBoolean()
  isActive: boolean;
}
