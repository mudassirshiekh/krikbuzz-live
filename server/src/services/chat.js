import { moderate } from '../ai/moderation.js';
import { HttpError } from '../lib/http.js';

export const CHAT_LIMIT = 5;
export const CHAT_WINDOW_MS = 10_000;
const HOLD_EXPIRY_MS = 5 * 60_000;

const publicMessage = (m, name) => ({ id: m.id, userId: m.userId, name, text: m.text, createdAt: m.createdAt });

/** Atomically counts the user's rolling window and records the attempt. */
async function reserve(prisma, { userId, matchId, text }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    const recent = await tx.chatMessage.count({
      where: { userId, createdAt: { gt: new Date(Date.now() - CHAT_WINDOW_MS) } },
    });
    if (recent >= CHAT_LIMIT) {
      throw new HttpError(429, `Limit is ${CHAT_LIMIT} messages every 10 seconds`, 'RATE_LIMITED');
    }
    return tx.chatMessage.create({ data: { userId, matchId, text, createdAt: new Date() } });
  });
}

function announce(hub, message, name) {
  hub.publish(message.matchId, { type: 'chat', matchId: message.matchId, message: publicMessage(message, name) });
}

export async function postMessage({ prisma, provider, hub }, { user, matchId, text }) {
  const message = await reserve(prisma, { userId: user.id, matchId, text });
  const { decision } = await moderate(text, provider);
  const status = { allow: 'VISIBLE', reject: 'REJECTED', hold: 'HELD' }[decision];
  await prisma.chatMessage.update({ where: { id: message.id }, data: { status } });

  if (decision === 'reject') {
    throw new HttpError(422, 'Message rejected: it breaks the chat guidelines', 'ABUSIVE');
  }
  if (decision === 'hold') {
    return {
      status: 202,
      body: { status: 'held', message: 'Held until moderation is available. It will appear if approved.' },
    };
  }
  announce(hub, message, user.name);
  return { status: 201, body: { message: publicMessage(message, user.name) } };
}

export async function recentMessages(prisma, matchId) {
  const rows = await prisma.chatMessage.findMany({
    where: { matchId, status: 'VISIBLE' },
    orderBy: { id: 'desc' },
    take: 50,
    include: { user: { select: { name: true } } },
  });
  return rows.reverse().map((m) => publicMessage(m, m.user.name));
}

/** Re-checks held messages once the provider is reachable; stale ones are dropped. */
export async function reviewHeld({ prisma, provider, hub }) {
  await prisma.chatMessage.updateMany({
    where: { status: 'HELD', createdAt: { lt: new Date(Date.now() - HOLD_EXPIRY_MS) } },
    data: { status: 'REJECTED' },
  });
  if (!provider.available) return;
  const held = await prisma.chatMessage.findMany({
    where: { status: 'HELD' },
    orderBy: { id: 'asc' },
    take: 5,
    include: { user: { select: { name: true } } },
  });
  for (const message of held) {
    // Unattended re-checks have their own small share of the daily requests.
    const { decision } = await moderate(message.text, provider, { kind: 'review', priority: 'low' });
    if (decision === 'hold') return;
    await prisma.chatMessage.update({
      where: { id: message.id },
      data: { status: decision === 'allow' ? 'VISIBLE' : 'REJECTED' },
    });
    if (decision === 'allow') announce(hub, message, message.user.name);
  }
}
