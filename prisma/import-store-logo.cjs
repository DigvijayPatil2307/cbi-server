const { readFileSync, statSync } = require('node:fs');
const { resolve } = require('node:path');
const { config } = require('dotenv');
const { Client } = require('pg');

const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const MAX_SIZE = 2 * 1024 * 1024;

function logoSvg(bytes) {
  if (!bytes.length || bytes.length > MAX_SIZE) throw new Error('Choose an image of up to 2 MB.');
  const isPng = bytes.subarray(0, 8).equals(PNG_SIGNATURE);
  const isJpeg = bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) &&
    bytes.at(-2) === 255 && bytes.at(-1) === 217;
  if (!isPng && !isJpeg) throw new Error('Choose the original PNG or JPEG file.');
  const type = isPng ? 'image/png' : 'image/jpeg';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 534" role="img">' +
    '<title>Shree Ganesh Prasad Traders</title><image width="1600" height="534" ' +
    'preserveAspectRatio="xMidYMid meet" href="data:' + type + ';base64,' +
    bytes.toString('base64') + '"/></svg>';
}

async function importLogo() {
  const filename = process.argv[2];
  if (!filename) throw new Error('Pass the path to the logo PNG or JPEG.');
  if (statSync(filename).size > MAX_SIZE) throw new Error('Choose an image of up to 2 MB.');
  const svg = logoSvg(readFileSync(filename));
  config({ quiet: true, path: ['../../.env.local', '../../.env', '../.env'].map((file) => resolve(__dirname, file)) });
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const db = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 6000, query_timeout: 8000 });
  try {
    await db.connect();
    await db.query(
      'INSERT INTO store_branding (id, logo_svg) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET logo_svg = EXCLUDED.logo_svg',
      [svg],
    );
    console.log('Store logo saved in PostgreSQL.');
  } finally {
    await db.end();
  }
}

if (require.main === module) {
  importLogo().catch((failure) => {
    console.error('Store logo import failed: ' + (failure.code || failure.message));
    process.exitCode = 1;
  });
}
module.exports = { logoSvg };
