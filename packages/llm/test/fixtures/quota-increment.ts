/**
 * Child-process fixture for script-exit.test.ts: increments a quota counter through Redis, then
 * closes the store. A script must stay alive while a Redis command is pending, and exit once the
 * store is closed.
 */
import { consoleLogger } from '../../src/logger.js';
import { FallbackQuotaStore, utcDay } from '../../src/ratelimit.js';

const store = new FallbackQuotaStore(process.env.REDIS_URL, consoleLogger);
const value = await store.increment('test:script-exit', utcDay(Date.now()));
const backend = store.backend;
await store.close();
console.log(`incremented ${backend} ${value}`);
