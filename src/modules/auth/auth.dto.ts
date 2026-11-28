import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class EmailDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class LoginDto extends EmailDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class ResetPasswordDto extends EmailDto {
  @Matches(/^\d{6}$/)
  code!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;
}
