import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

config({ path: ['../.env.local', '../.env', '.env'] });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL,
  },
});
