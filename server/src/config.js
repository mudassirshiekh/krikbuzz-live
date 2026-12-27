import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

export function loadConfig(env = process.env) {
  const missing = ['DATABASE_URL', 'JWT_SECRET'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(', ')} (see .env.example)`);
  if (env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');

  return {
    port: Number(env.PORT) || 4000,
    databaseUrl: env.DATABASE_URL,
    jwtSecret: env.JWT_SECRET,
    googleClientId: env.GOOGLE_CLIENT_ID?.trim() || undefined,
    adminEmail: env.ADMIN_EMAIL,
    adminPassword: env.ADMIN_PASSWORD,
    demoEmail: env.DEMO_EMAIL,
    demoPassword: env.DEMO_PASSWORD,
    host: env.HOST || '0.0.0.0',
    ballRetention: env.BALL_RETENTION ? Number(env.BALL_RETENTION) : 100_000,
    tickMs: Number(env.TICK_MS) || 2500,
    simulatorEnabled: env.SIMULATOR_ENABLED !== 'false',
    trustProxy: env.TRUST_PROXY === 'true',
    ai: {
      provider: (env.AI_PROVIDER || 'none').toLowerCase(),
      geminiKey: env.GEMINI_API_KEY,
      groqKey: env.GROQ_API_KEY,
      model: env.AI_MODEL,
      commentaryRpm: Number(env.AI_COMMENTARY_RPM) || 6,
    },
  };
}
