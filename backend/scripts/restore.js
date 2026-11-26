/**
 * Petrol Pump Management System - Database Restore Script
 * Usage: node scripts/restore.js <path-to-sql-file>
 */
import { exec } from 'child_process';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

const backupFile = process.argv[2];
if (!backupFile) {
  console.error('❌ Please specify a backup SQL file to restore: node scripts/restore.js ./backups/<file>.sql');
  process.exit(1);
}

if (!fs.existsSync(backupFile)) {
  console.error(`❌ Specified backup file does not exist: ${backupFile}`);
  process.exit(1);
}

const dbUrl = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5436/petrol_pump_db?schema=public';

try {
  const parsed = new URL(dbUrl);
  const host = parsed.hostname;
  const port = parsed.port || '5432';
  const username = parsed.username;
  const password = parsed.password;
  const dbName = parsed.pathname.replace(/^\//, '');

  const env = { ...process.env, PGPASSWORD: password };
  const cmd = `psql -h ${host} -p ${port} -U ${username} -d ${dbName} -f "${backupFile}"`;

  console.log(`♻️ Restoring database "${dbName}" from ${backupFile}...`);

  exec(cmd, { env }, (error, stdout, stderr) => {
    if (error) {
      console.error('❌ Restore failed:', error.message);
      return;
    }
    console.log('✅ Database restored successfully!');
  });
} catch (err) {
  console.error('❌ Error executing database restore:', err);
}
