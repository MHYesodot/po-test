import type { FastifyInstance } from 'fastify';

import type { Env } from '../env.js';

export function startAuditPruner(app: FastifyInstance, env: Env) {
  if (env.NODE_ENV === 'test') {
    return;
  }

  const retentionDays = env.AUDIT_RETENTION_DAYS;
  const intervalMinutes = env.AUDIT_PRUNE_INTERVAL_MINUTES;
  const intervalMs = intervalMinutes * 60 * 1000;

  let running = false;

  async function runOnce() {
    if (running) return;
    running = true;

    try {
      const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
      const result = await app.prisma.auditEvent.deleteMany({
        where: {
          createdAt: { lt: cutoff }
        }
      });

      if (result.count > 0) {
        app.log.info({ deleted: result.count, cutoff }, 'audit pruner deleted events');
      }
    } catch (err) {
      app.log.error({ err }, 'audit pruner failed');
    } finally {
      running = false;
    }
  }

  app.log.info(
    { retentionDays, intervalMinutes },
    'audit pruner started (best-effort; failures do not affect requests)'
  );

  // Run once on startup, then periodically.
  void runOnce();

  const timer = setInterval(() => {
    void runOnce();
  }, intervalMs);

  // Don't keep the process alive just for pruning.
  timer.unref?.();

  app.addHook('onClose', async () => {
    clearInterval(timer);
  });
}
