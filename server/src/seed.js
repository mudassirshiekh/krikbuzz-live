// Idempotent seed: the demo match and the optional admin account.
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { loadConfig } from './config.js';
import { ensureMatch } from './engine/simulator.js';
import { BCRYPT_ROUNDS } from './routes/auth.js';

export async function seed(prisma, { adminEmail, adminPassword }) {
  await ensureMatch(prisma, 'demo');
  if (!adminEmail || !adminPassword) return;
  if (adminPassword.length < 8) throw new Error('ADMIN_PASSWORD must be at least 8 characters');

  const email = adminEmail.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(adminPassword, BCRYPT_ROUNDS);
  await prisma.user.upsert({
    where: { email },
    create: { email, name: 'Match Admin', passwordHash, role: 'ADMIN' },
    // Promoting an account removes any Google link: admins sign in by password only.
    update: { passwordHash, role: 'ADMIN', googleSub: null },
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prisma = new PrismaClient();
  await seed(prisma, loadConfig());
  await prisma.$disconnect();
  console.log('Seed complete');
}
