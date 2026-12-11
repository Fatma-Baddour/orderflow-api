import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateProductDto {
  @ApiProperty({ example: 'KB-MECH-001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  sku: string;

  @ApiProperty({ example: 'Mechanical Wireless Keyboard' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({ example: 'Compact 75% hot-swappable mechanical keyboard' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ example: 'Peripherals' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  category: string;

  @ApiProperty({ example: 7999, description: 'Unit price in integer cents' })
  @IsInt()
  @Min(1)
  priceCents: number;

  @ApiProperty({ example: 25 })
  @IsInt()
  @Min(0)
  stockQuantity: number;
}
