import Database from 'better-sqlite3'

export function createAppDatabase(filename: string): Database.Database {
  const database = new Database(filename)
  database.pragma('foreign_keys = ON')
  database.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`)

  const migration = database
    .prepare('SELECT version FROM schema_migrations WHERE version = 1')
    .get()
  if (!migration) {
    database.transaction(() => {
      database.exec(`
        CREATE TABLE groups (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE temporary_items (
          id TEXT PRIMARY KEY,
          group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE RESTRICT,
          title TEXT NOT NULL,
          due_at TEXT NOT NULL,
          reminder_at TEXT,
          completed_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE reminder_notifications (
          id TEXT PRIMARY KEY,
          item_id TEXT NOT NULL REFERENCES temporary_items(id) ON DELETE CASCADE,
          triggered_at TEXT NOT NULL
        );

        CREATE TABLE settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
      `)
      database
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?)')
        .run(new Date().toISOString())
    })()
  }

  return database
}
