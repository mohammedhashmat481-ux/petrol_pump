import EmbeddedPostgres from 'embedded-postgres';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import net from 'net';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// Load environment variables
dotenv.config({ path: path.join(rootDir, '.env') });

function isPortInUse(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        resolve(true);
      } else {
        resolve(false);
      }
    });
    server.once('listening', () => {
      server.close();
      resolve(false);
    });
    server.listen(port);
  });
}

async function main() {
  const dbPort = parseInt(process.env.DB_PORT || '5436', 10);
  const dbName = process.env.DB_NAME || 'petrol_pump_db';
  const dbDirName = process.env.DB_DIR || '.postgres-pump-data';

  console.log(`⚡ Initializing Local Embedded PostgreSQL Database Server (Port ${dbPort})...`);
  
  const dataDirPath = path.join(rootDir, dbDirName);
  if (!fs.existsSync(dataDirPath)) {
    fs.mkdirSync(dataDirPath, { recursive: true });
  }

  const portOccupied = await isPortInUse(dbPort);

  if (!portOccupied) {
    const pg = new EmbeddedPostgres({
      databaseDir: dataDirPath,
      port: dbPort,
      user: 'postgres',
      password: 'postgres',
      dbName: dbName,
      persistent: true
    });

    try {
      await pg.initialise();
    } catch (initErr) {
      // If already initialized, continue to start
    }

    try {
      await pg.start();
      console.log(`✅ Local PostgreSQL Database Server started on port ${dbPort}`);
    } catch (err) {
      console.log(`ℹ️ PostgreSQL server status on port ${dbPort}: (${err.message || 'active'})`);
    }
  } else {
    console.log(`ℹ️ PostgreSQL port ${dbPort} is already active. Connecting...`);
  }

  process.env.DATABASE_URL = `postgresql://postgres:postgres@localhost:${dbPort}/${dbName}?schema=public`;

  console.log('🔄 Syncing Prisma schema with PostgreSQL database...');
  try {
    execSync('npx prisma db push --skip-generate', { cwd: rootDir, stdio: 'inherit', env: process.env });
    console.log('✅ Prisma database schema synchronized!');

    console.log('🌱 Seeding default master configuration...');
    try {
      execSync('npx tsx prisma/seed.ts', { cwd: rootDir, stdio: 'inherit', env: process.env });
      console.log('🎉 Master Petrol Pump configuration seeded!');
    } catch (seedErr) {
      console.log('ℹ️ Seed notice:', seedErr.message);
    }
  } catch (err) {
    console.error('⚠️ Database sync note:', err.message);
  }

  if (process.argv.includes('--daemon')) {
    console.log(`📌 PostgreSQL Database Server daemon running on port ${dbPort}...`);
    setInterval(() => {}, 1000 * 60 * 60);
  }
}

main().catch(console.error);
