import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length, Matches, ValidateBy } from 'class-validator';
import { gstinMessage, isContactPhone, isOptionalGstin, phoneMessage } from '../../common/contact-validation';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const units = ['Bags', 'Kilograms', 'Grams', 'Pieces', 'Liters', 'Boxes', 'Meters'];
const singleLine = () => Matches(/^[^\p{Cc}]*$/u, { message: '$property must be a single line of text' });

export class ProductInput {
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  @singleLine()
  name!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 120)
  @singleLine()
  brand!: string;

  @IsIn(units)
  unit!: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @Length(0, 160)
  @singleLine()
  packageDetails?: string;
}

export class SupplierInput {
  @Transform(trim)
  @IsString()
  @Length(1, 160)
  @singleLine()
  name!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 30)
  @ValidateBy({ name: 'contactPhone', validator: { validate: (value) => typeof value === 'string' && isContactPhone(value), defaultMessage: () => phoneMessage } })
  phone!: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @IsOptional()
  @IsString()
  @ValidateBy({ name: 'gstin', validator: { validate: (value) => typeof value === 'string' && isOptionalGstin(value), defaultMessage: () => gstinMessage } })
  gstin?: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @Length(0, 240)
  @singleLine()
  location?: string;
}
