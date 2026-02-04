import pino from 'pino';
import { Writable } from 'node:stream';
import assert from 'node:assert/strict';

import { getLoggerOptions } from '../logger.js';

async function main() {
  const secret = `cz_pat_test_secret_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  let output = '';

  const sink = new Writable({
    write(chunk, _enc, cb) {
      output += chunk.toString('utf8');
      cb();
    }
  });

  const logger = pino(getLoggerOptions('info'), sink);

  logger.info(
    {
      req: {
        headers: {
          authorization: `Basic ${secret}`,
          cookie: `sid=${secret}`,
          'x-internal-api-key': secret
        },
        body: {
          accessToken: secret,
          token: secret,
          password: secret
        }
      }
    },
    'redaction.check'
  );

  // allow stream to flush
  await new Promise<void>((resolve) => setImmediate(resolve));

  assert.ok(output.length > 0, 'expected logger output');
  assert.ok(!output.includes(secret), 'secret must not appear in logs');
  assert.ok(output.includes('[REDACTED]'), 'expected redaction censor to appear in logs');
}

await main();
