import { PrismaClient } from '@prisma/client';

function buildDatasourceUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  if (raw.includes('connection_limit=')) return raw;
  const separator = raw.includes('?') ? '&' : '?';
  return `${raw}${separator}connection_limit=12&pool_timeout=20`;
}

const tunedUrl = buildDatasourceUrl();

export const prisma = new PrismaClient({
  ...(tunedUrl ? { datasources: { db: { url: tunedUrl } } } : {}),
  log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error']
});

process.on('beforeExit', async () => {
  await prisma.$disconnect();
});
