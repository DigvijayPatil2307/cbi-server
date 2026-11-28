import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const units = ['Bags', 'Kilograms', 'Grams', 'Pieces', 'Liters', 'Boxes', 'Meters'];

export class ProductInput {
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 120)
  brand!: string;

  @IsIn(units)
  unit!: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @Length(0, 160)
  packageDetails?: string;
}

export class SupplierInput {
  @Transform(trim)
  @IsString()
  @Length(1, 160)
  name!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 40)
  phone!: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @Length(0, 40)
  gstin?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @Length(0, 240)
  location?: string;
}
