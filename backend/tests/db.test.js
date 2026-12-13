import test from 'node:test';
import assert from 'node:assert/strict';
import { withTransaction } from '../src/db.js';

function fakePool({ failCommit = false } = {}) {
  const events = [];
  const client = {
    async query(sql) {
      events.push(sql);
      if (sql === 'COMMIT' && failCommit) throw new Error('commit failed');
      return { rows: [] };
    },
    release() { events.push('RELEASE'); },
  };
  return { events, async connect() { events.push('CONNECT'); return client; } };
}

test('transaction commits and releases a client after successful work', async () => {
  const pool = fakePool();
  const result = await withTransaction(async query => {
    await query('INSERT INTO example(id) VALUES($1)', ['one']);
    return 'ok';
  }, pool);
  assert.equal(result, 'ok');
  assert.deepEqual(pool.events, ['CONNECT','BEGIN','INSERT INTO example(id) VALUES($1)','COMMIT','RELEASE']);
});

test('transaction rolls back and releases after work fails', async () => {
  const pool = fakePool();
  await assert.rejects(withTransaction(async () => { throw new Error('failure'); }, pool), /failure/);
  assert.deepEqual(pool.events, ['CONNECT','BEGIN','ROLLBACK','RELEASE']);
});

test('commit failure triggers rollback and preserves failure', async () => {
  const pool = fakePool({ failCommit: true });
  await assert.rejects(withTransaction(async () => 'ok', pool), /commit failed/);
  assert.deepEqual(pool.events, ['CONNECT','BEGIN','COMMIT','ROLLBACK','RELEASE']);
});
