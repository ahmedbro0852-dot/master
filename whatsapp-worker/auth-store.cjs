'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_FILENAME = 'auth-state.db';

function fixFileName(file) {
  return String(file || '').replace(/\//g, '__').replace(/:/g, '-');
}

function isLegacyAuthJson(name) {
  if (!name || name.startsWith('.')) return false;
  return name.endsWith('.json');
}

function prefixOfKey(key) {
  const prefixes = [
    'app-state-sync-version',
    'app-state-sync-key',
    'sender-key-memory',
    'lid-mapping',
    'device-list',
    'sender-key',
    'pre-key',
    'session',
    'tctoken',
    'creds'
  ];
  for (const p of prefixes) {
    if (key === p || key.startsWith(p + '-')) return p;
  }
  return 'other';
}

function configureDb(db) {
  db.exec(`
    PRAGMA journal_mode = DELETE;
    PRAGMA synchronous = NORMAL;
    PRAGMA auto_vacuum = INCREMENTAL;
    CREATE TABLE IF NOT EXISTS kv (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL
    );
  `);
}

function yieldLoop() {
  return new Promise(resolve => setImmediate(resolve));
}

async function migrateLegacyFiles(authDir, dbPath, logger = console) {
  fs.mkdirSync(authDir, { recursive: true });
  const entries = await fs.promises.readdir(authDir);
  const legacyFiles = entries.filter(isLegacyAuthJson);
  const summary = {
    migratedCount: 0,
    skippedInvalid: 0,
    legacyBytes: 0,
    dbBytesAfter: 0,
    byPrefix: {}
  };

  // Remove orphaned temp files from interrupted writes
  for (const f of entries) {
    if (f.endsWith('.tmp') && !f.startsWith('.')) {
      try { await fs.promises.rm(path.join(authDir, f), { force: true }); } catch {}
    }
  }

  if (legacyFiles.length === 0) {
    if (fs.existsSync(dbPath)) {
      try { summary.dbBytesAfter = fs.statSync(dbPath).size; } catch {}
    }
    return summary;
  }

  if (typeof logger?.info === 'function') {
    logger.info({ totalLegacyFiles: legacyFiles.length }, 'Starting async migration of legacy Baileys auth files into compact SQLite');
  }

  // Stage SQLite migration in os.tmpdir() so migration succeeds even if authDir volume is at 100% ENOSPC
  const tmpDbPath = path.join(os.tmpdir(), `baileys-auth-migrate-${process.pid}-${Date.now()}.db`);
  try {
    if (fs.existsSync(dbPath)) {
      await fs.promises.copyFile(dbPath, tmpDbPath);
    }
    const staging = new DatabaseSync(tmpDbPath);
    configureDb(staging);
    const upsert = staging.prepare('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)');

    const migratedNames = [];
    const CHUNK = 64;
    let sinceLog = 0;

    for (let i = 0; i < legacyFiles.length; i += CHUNK) {
      const slice = legacyFiles.slice(i, i + CHUNK);
      const batch = await Promise.all(slice.map(async name => {
        const full = path.join(authDir, name);
        try {
          const raw = (await fs.promises.readFile(full, 'utf8')).trim();
          return { name, raw, bytes: Buffer.byteLength(raw, 'utf8'), ok: true };
        } catch {
          return { name, raw: '', bytes: 0, ok: false };
        }
      }));

      staging.exec('BEGIN');
      for (const item of batch) {
        summary.legacyBytes += item.bytes;
        if (!item.ok || !item.raw) {
          summary.skippedInvalid++;
          migratedNames.push(item.name);
          continue;
        }
        try {
          JSON.parse(item.raw);
          const key = item.name.slice(0, -5);
          upsert.run(key, item.raw);
          const pfx = prefixOfKey(key);
          summary.byPrefix[pfx] = (summary.byPrefix[pfx] || 0) + 1;
          summary.migratedCount++;
          migratedNames.push(item.name);
        } catch {
          summary.skippedInvalid++;
          migratedNames.push(item.name);
        }
      }
      staging.exec('COMMIT');

      sinceLog += slice.length;
      if (sinceLog >= 5000) {
        sinceLog = 0;
        if (typeof logger?.info === 'function') {
          logger.info({ processed: Math.min(i + CHUNK, legacyFiles.length), total: legacyFiles.length }, 'auth_migration_read_progress');
        }
      }
      await yieldLoop();
    }
    staging.close();

    // Free volume space FIRST by deleting all non-creds legacy JSON files in parallel batches
    let hadCredsFile = false;
    const toDelete = [];
    for (const name of migratedNames) {
      if (name === 'creds.json') {
        hadCredsFile = true;
        continue;
      }
      toDelete.push(name);
    }
    for (let i = 0; i < toDelete.length; i += CHUNK) {
      const slice = toDelete.slice(i, i + CHUNK);
      await Promise.all(slice.map(name => fs.promises.rm(path.join(authDir, name), { force: true }).catch(() => {})));
      if ((i / CHUNK) % 4 === 0) await yieldLoop();
    }

    // Copy compact SQLite DB into authDir atomically
    const targetTmp = dbPath + '.migrating';
    await fs.promises.copyFile(tmpDbPath, targetTmp);
    await fs.promises.rename(targetTmp, dbPath);

    // Only delete legacy creds.json after auth-state.db is safely in place
    if (hadCredsFile) {
      await fs.promises.rm(path.join(authDir, 'creds.json'), { force: true }).catch(() => {});
    }

    try { summary.dbBytesAfter = fs.statSync(dbPath).size; } catch {}
    if (typeof logger?.info === 'function') {
      logger.info(summary, 'Migrated legacy multi-file Baileys auth state into compact SQLite store');
    }
    return summary;
  } finally {
    for (const suffix of ['', '-journal', '-wal', '-shm']) {
      try { fs.rmSync(tmpDbPath + suffix, { force: true }); } catch {}
    }
  }
}

async function useCompactAuthState(authDir, baileys, logger = console) {
  const { BufferJSON, initAuthCreds, proto } = baileys;
  const dbPath = path.join(authDir, DB_FILENAME);
  const migration = await migrateLegacyFiles(authDir, dbPath, logger);

  const db = new DatabaseSync(dbPath);
  configureDb(db);

  const stmtGet = db.prepare('SELECT v FROM kv WHERE k = ?');
  const stmtSet = db.prepare('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)');
  const stmtDel = db.prepare('DELETE FROM kv WHERE k = ?');
  const stmtCount = db.prepare('SELECT COUNT(*) AS cnt FROM kv');

  let closed = false;
  let writeCount = 0;

  function readKey(k) {
    if (closed) return null;
    try {
      const row = stmtGet.get(k);
      if (!row || typeof row.v !== 'string') return null;
      return JSON.parse(row.v, BufferJSON.reviver);
    } catch {
      return null;
    }
  }

  function safeReclaimSpace() {
    if (closed) return;
    try {
      db.exec('PRAGMA incremental_vacuum(200);');
    } catch {}
  }

  function writeKey(k, data) {
    if (closed) return;
    const raw = JSON.stringify(data, BufferJSON.replacer);
    try {
      stmtSet.run(k, raw);
      writeCount++;
      if (writeCount % 500 === 0) safeReclaimSpace();
    } catch (err) {
      if (err?.code === 'ENOSPC' || /database or disk is full/i.test(String(err?.message || ''))) {
        try {
          // Prune non-critical tctoken cache if disk ever gets tight, never touching creds/sessions/app-state
          db.exec("DELETE FROM kv WHERE k LIKE 'tctoken-%'; PRAGMA incremental_vacuum;");
          stmtSet.run(k, raw);
          if (typeof logger?.warn === 'function') logger.warn({ key: k }, 'Reclaimed SQLite space after disk pressure');
          return;
        } catch {}
      }
      if (typeof logger?.warn === 'function') logger.warn({ err: err?.message, key: k }, 'auth_store_write_error');
    }
  }

  const creds = readKey('creds') || initAuthCreds();

  const keys = {
    get: async (type, ids) => {
      const data = {};
      if (closed || !Array.isArray(ids)) return data;
      for (const id of ids) {
        let value = readKey(fixFileName(`${type}-${id}`));
        if (type === 'app-state-sync-key' && value && proto?.Message?.AppStateSyncKeyData?.fromObject) {
          value = proto.Message.AppStateSyncKeyData.fromObject(value);
        }
        data[id] = value;
      }
      return data;
    },
    set: async (data) => {
      if (closed || !data || typeof data !== 'object') return;
      try {
        db.exec('BEGIN');
        for (const category in data) {
          const entries = data[category];
          if (!entries || typeof entries !== 'object') continue;
          for (const id in entries) {
            const value = entries[id];
            const k = fixFileName(`${category}-${id}`);
            if (value) {
              stmtSet.run(k, JSON.stringify(value, BufferJSON.replacer));
            } else {
              stmtDel.run(k);
            }
          }
        }
        db.exec('COMMIT');
        writeCount++;
        if (writeCount % 200 === 0) safeReclaimSpace();
      } catch (err) {
        try { db.exec('ROLLBACK'); } catch {}
        if (err?.code === 'ENOSPC' || /database or disk is full/i.test(String(err?.message || ''))) {
          try {
            db.exec("DELETE FROM kv WHERE k LIKE 'tctoken-%'; PRAGMA incremental_vacuum;");
            if (typeof logger?.warn === 'function') logger.warn({ err: err?.message }, 'auth_store_reclaimed_after_full');
          } catch {}
          return;
        }
        if (typeof logger?.warn === 'function') logger.warn({ err: err?.message }, 'auth_store_batch_write_error');
      }
    }
  };

  function getStats() {
    let dbBytes = 0;
    let keyCount = 0;
    try { dbBytes = fs.statSync(dbPath).size; } catch {}
    if (!closed) {
      try { keyCount = Number(stmtCount.get()?.cnt || 0); } catch {}
    }
    return { dbBytes, keyCount, migratedCount: migration.migratedCount };
  }

  function close() {
    if (closed) return;
    closed = true;
    try { db.close(); } catch {}
  }

  return {
    state: { creds, keys },
    saveCreds: async () => writeKey('creds', creds),
    close,
    getStats,
    migration
  };
}

module.exports = {
  DB_FILENAME,
  fixFileName,
  isLegacyAuthJson,
  migrateLegacyFiles,
  useCompactAuthState
};
