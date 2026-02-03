import 'dotenv/config';

import { connect } from 'nats';

import { loadEnv } from './env.js';
import { createPrisma } from './db.js';

const env = loadEnv(process.env);
const natsUrl = process.env.NATS_URL ?? 'nats://localhost:4225';

const prisma = createPrisma();

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const nc = await connect({ servers: natsUrl });
  // eslint-disable-next-line no-console
  console.log(`outbox worker connected to ${natsUrl}`);

  try {
    // simple poll loop (v0). Later: use SKIP LOCKED + batching + exponential backoff.
    // This is enough to validate the outbox contract end-to-end locally.
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const pending = await prisma.outboxEvent.findMany({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'asc' },
        take: 50
      });

      if (pending.length === 0) {
        await sleep(500);
        continue;
      }

      for (const evt of pending) {
        try {
          const data = (() => {
            try {
              return JSON.parse(evt.payloadJson);
            } catch {
              return { raw: evt.payloadJson };
            }
          })();

          const envelope = {
            id: evt.id,
            type: evt.topic,
            version: evt.version,
            occurredAt: evt.occurredAt.toISOString(),
            aggregate: evt.aggregateType && evt.aggregateId ? { type: evt.aggregateType, id: evt.aggregateId } : null,
            traceId: evt.traceId,
            data
          };

          nc.publish(evt.topic, JSON.stringify(envelope));

          await prisma.outboxEvent.update({
            where: { id: evt.id },
            data: {
              status: 'PUBLISHED',
              publishedAt: new Date(),
              attemptCount: { increment: 1 },
              lastError: null
            }
          });
        } catch (err) {
          await prisma.outboxEvent.update({
            where: { id: evt.id },
            data: {
              status: 'FAILED',
              attemptCount: { increment: 1 },
              lastError: err instanceof Error ? err.message : String(err)
            }
          });
        }
      }
    }
  } finally {
    await prisma.$disconnect();
    await nc.drain();
  }
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
