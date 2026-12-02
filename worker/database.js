// Match Wrangler's D1 migration log so dashboard and CLI deploys use the same schema.
const initializedDatabases = new WeakSet();
const migrationLog = 'd1_migrations';

async function appliedMigrations(store) {
  const table = await store.prepare('SELECT name FROM sqlite_master WHERE type=? AND name=?')
    .bind('table', migrationLog).first();
  if (!table) return new Set();
  const {results}=await store.prepare('SELECT name FROM d1_migrations').all();
  return new Set(results.map(row=>row.name));
}

async function initializeDatabase(store) {
  if (initializedDatabases.has(store)) return;
  const applied = await appliedMigrations(store);
  if (!applied.size) {
    await store.prepare(`CREATE TABLE IF NOT EXISTS d1_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`).run();
  }
  for (const migration of databaseMigrations) {
    if (applied.has(migration.name)) continue;
    const journalEntry = store.prepare('INSERT INTO d1_migrations (name) VALUES (?)').bind(migration.name);
    try {
      await store.batch([...migration.statements.map(sql=>store.prepare(sql)),journalEntry]);
    } catch (error) {
      // Another request or Wrangler may have applied the migration concurrently.
      const current = await store.prepare('SELECT name FROM d1_migrations WHERE name=?').bind(migration.name).first();
      if (!current) throw error;
    }
  }
  initializedDatabases.add(store);
}
