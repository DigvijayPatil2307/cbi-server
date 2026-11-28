import { Controller, Get, Header, NotFoundException, StreamableFile } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PublicRoute } from './auth.guard';

@Controller('branding')
export class BrandingController {
  constructor(private readonly db: PrismaService) {}

  @PublicRoute()
  @Get('logo')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'; img-src data:; sandbox")
  async logo() {
    const store = await this.db.storeBranding.findUnique({ where: { id: 1 }, select: { logoSvg: true } });
    if (!store) throw new NotFoundException('Store logo has not been imported.');
    return new StreamableFile(Buffer.from(store.logoSvg), { type: 'image/svg+xml' });
  }
}
