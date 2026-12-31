'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { useCompactAuthState, DB_FILENAME, fixFileName } = require('../whatsapp-worker/auth-store.cjs');

const fakeBaileys = {
  BufferJSON: {
    replacer: (_k, v) => (v && typeof v === 'object' && v.type === 'Buffer' && Array.isArray(v.data)
      ? { type: 'Buffer', data: Buffer.from(v.data).toString('base64') }
      : v),
    reviver: (_k, v) => (v && typeof v === 'object' && v.type === 'Buffer' && typeof v.data === 'string'
      ? Buffer.from(v.data, 'base64')
      : v)
  },
  initAuthCreds: () => ({ registered: false, noiseKey: Buffer.from('init') }),
  proto: {
    Message: {
      AppStateSyncKeyData: {
        fromObject: obj => ({ ...obj, _fromProto: true })
      }
    }
  }
};

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-auth-store-test-'));
  try {
    // 1. Seed legacy multi-file JSONs + corrupted ENOSPC file + hidden marker file
    const credsPayload = { registered: true, me: { id: '201500950624:1@s.whatsapp.net' }, keyBuf: Buffer.from('secret-bytes') };
    fs.writeFileSync(path.join(dir, 'creds.json'), JSON.stringify(credsPayload, fakeBaileys.BufferJSON.replacer));
    fs.writeFileSync(path.join(dir, fixFileName('session-201001234567:0') + '.json'), JSON.stringify({ chain: 42 }));
    fs.writeFileSync(path.join(dir, fixFileName('app-state-sync-key-AA/BB') + '.json'), JSON.stringify({ keyData: Buffer.from('k1') }, fakeBaileys.BufferJSON.replacer));
    fs.writeFileSync(path.join(dir, 'lid-mapping-99999.json'), JSON.stringify('201001234567'));
    fs.writeFileSync(path.join(dir, 'session-corrupted-enospc.json'), '{"truncated":');
    fs.writeFileSync(path.join(dir, '.vision-check-v2.json'), '{"local":true,"provider":true}');

    const silentLogger = { info() {}, warn() {} };
    const store = await useCompactAuthState(dir, fakeBaileys, silentLogger);

    // 2. Legacy files migrated and deleted; hidden marker preserved; SQLite DB created
    assert.equal(store.migration.migratedCount, 4);
    assert.equal(store.migration.skippedInvalid, 1);
    const remaining = fs.readdirSync(dir).sort();
    assert.deepEqual(remaining, ['.vision-check-v2.json', DB_FILENAME]);

    // 3. Creds & BufferJSON round-trip
    assert.equal(store.state.creds.registered, true);
    assert.equal(store.state.creds.me.id, '201500950624:1@s.whatsapp.net');
    assert(Buffer.isBuffer(store.state.creds.keyBuf));
    assert.equal(store.state.creds.keyBuf.toString(), 'secret-bytes');

    // 4. Keys get (including colon/slash fixFileName & AppStateSyncKeyData.fromObject)
    const sessions = await store.state.keys.get('session', ['201001234567:0', 'missing']);
    assert.deepEqual(sessions['201001234567:0'], { chain: 42 });
    assert.equal(sessions.missing, null);

    const appKeys = await store.state.keys.get('app-state-sync-key', ['AA/BB']);
    assert.equal(appKeys['AA/BB']._fromProto, true);
    assert.equal(appKeys['AA/BB'].keyData.toString(), 'k1');

    // 5. Keys set (batch upsert + delete) and saveCreds persistence across reopen
    await store.state.keys.set({
      'pre-key': { '10': { pub: Buffer.from('pub10') } },
      'lid-mapping': { '99999': null }
    });
    store.state.creds.lastSync = 123456;
    await store.saveCreds();
    const stats = store.getStats();
    assert(stats.dbBytes > 0 && stats.keyCount >= 4);
    store.close();

    // 6. Reopen from SQLite cleanly without re-migrating
    const store2 = await useCompactAuthState(dir, fakeBaileys, silentLogger);
    assert.equal(store2.migration.migratedCount, 0);
    assert.equal(store2.state.creds.lastSync, 123456);
    const pk = await store2.state.keys.get('pre-key', ['10']);
    assert.equal(pk['10'].pub.toString(), 'pub10');
    const deleted = await store2.state.keys.get('lid-mapping', ['99999']);
    assert.equal(deleted['99999'], null);
    store2.close();

    console.log('PASS: compact SQLite Baileys auth store migration, BufferJSON round-trip, ENOSPC-corrupt skip, and persistence');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
