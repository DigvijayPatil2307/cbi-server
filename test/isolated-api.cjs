require('reflect-metadata');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const { ValidationPipe } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { parse } = require('dotenv');
const { GlobalExceptionFilter } = require('../dist/common/exceptions/http-exception.filter');
const { TransformInterceptor } = require('../dist/common/interceptors/transform.interceptor');

const isolatedUrl = process.env.CBI_TEST_DATABASE_URL;
const permitted = process.env.CBI_TEST_ALLOW_WRITES === '1';
const serverRoot = resolve(__dirname, '..');

function identity(value) {
  const url = new URL(value);
  return url.hostname.replace('-pooler.', '.') + ':' + (url.port || '5432') + url.pathname;
}

function configureTestEnvironment() {
  const knownUrls = [process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED];
  for (const path of ['../.env.local', '../.env', '.env']) {
    const file = resolve(serverRoot, path);
    if (existsSync(file)) {
      const source = parse(readFileSync(file));
      knownUrls.push(source.DATABASE_URL, source.DATABASE_URL_UNPOOLED);
    }
  }
  assert.ok(!knownUrls.filter(Boolean).some((value) => identity(value) === identity(isolatedUrl)),
    'CBI_TEST_DATABASE_URL must point to a separate test database or branch.');
  Object.assign(process.env, {
    DATABASE_URL: isolatedUrl, ADMIN_EMAIL: 'cbi-test@example.test',
    ADMIN_INITIAL_PASSWORD: 'test-only-database-password', ADMIN_INITIAL_PASSWORD_HASH: '',
    OTP_SECRET: 'isolated-test-secret', NODE_ENV: 'development',
  });
}

async function startTestApi() {
  assert.ok(isolatedUrl && permitted, 'Set the isolated PostgreSQL URL and allow test writes.');
  configureTestEnvironment();
  const migration = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
    cwd: serverRoot,
    env: { ...process.env, DATABASE_URL_UNPOOLED: isolatedUrl },
    encoding: 'utf8', timeout: 120_000,
  });
  assert.equal(migration.status, 0, 'Prisma could not apply migrations on the isolated test database.');
  const { AppModule } = require('../dist/app.module');
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  try {
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.listen(0, '127.0.0.1');
  } catch (failure) {
    await app.close();
    throw failure;
  }
  return app;
}

module.exports = { startTestApi, isolatedUrl, permitted };
