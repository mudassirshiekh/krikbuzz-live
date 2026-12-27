// Idempotent seed: the demo match, the optional admin account and the optional
// evaluator (fan) account.
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { loadConfig } from './config.js';
import { ensureMatch } from './engine/simulator.js';
import { BCRYPT_ROUNDS } from './routes/auth.js';

export async function seed(prisma, config) {
  await ensureMatch(prisma, 'demo');
  await seedAdmin(prisma, config);
  await seedEvaluator(prisma, config);
}

async function seedAdmin(prisma, { adminEmail, adminPassword }) {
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

// A shared, published login, so it is always a plain fan and never an admin.
async function seedEvaluator(prisma, { adminEmail, demoEmail, demoPassword }) {
  if (!demoEmail || !demoPassword) return;
  if (demoPassword.length < 8) throw new Error('DEMO_PASSWORD must be at least 8 characters');

  const email = demoEmail.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (email === adminEmail?.trim().toLowerCase() || existing?.role === 'ADMIN') {
    throw new Error('DEMO_EMAIL must not be an admin account');
  }
  const passwordHash = await bcrypt.hash(demoPassword, BCRYPT_ROUNDS);
  await prisma.user.upsert({
    where: { email },
    create: { email, name: 'Demo Evaluator', passwordHash },
    update: { passwordHash, googleSub: null },
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prisma = new PrismaClient();
  await seed(prisma, loadConfig());
  await prisma.$disconnect();
  console.log('Seed complete');
}
