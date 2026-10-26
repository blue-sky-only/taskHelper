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

  const attachmentMigration = database
    .prepare('SELECT version FROM schema_migrations WHERE version = 2')
    .get()
  if (!attachmentMigration) {
    database.transaction(() => {
      database.exec(`
        CREATE TABLE attachment_tasks (
          id TEXT PRIMARY KEY,
          group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE RESTRICT,
          title TEXT NOT NULL,
          introduction TEXT NOT NULL DEFAULT '',
          content TEXT NOT NULL DEFAULT '',
          due_at TEXT NOT NULL,
          reminder_at TEXT,
          completed_at TEXT,
          archived_at TEXT,
          folder_path TEXT NOT NULL UNIQUE,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE attachment_subtasks (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL REFERENCES attachment_tasks(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          due_at TEXT NOT NULL,
          reminder_at TEXT,
          completed_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE attachments (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL REFERENCES attachment_tasks(id) ON DELETE CASCADE,
          file_name TEXT NOT NULL,
          relative_path TEXT NOT NULL,
          media_type TEXT NOT NULL,
          created_at TEXT NOT NULL,
          UNIQUE(task_id, relative_path)
        );

        CREATE TABLE tags (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL COLLATE NOCASE UNIQUE,
          color TEXT NOT NULL CHECK (color GLOB '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE attachment_task_tags (
          task_id TEXT NOT NULL REFERENCES attachment_tasks(id) ON DELETE CASCADE,
          tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
          PRIMARY KEY (task_id, tag_id)
        );

        CREATE INDEX attachment_tasks_group_idx ON attachment_tasks(group_id, archived_at, due_at);
        CREATE INDEX attachment_subtasks_task_idx ON attachment_subtasks(task_id, due_at);
        CREATE INDEX attachments_task_idx ON attachments(task_id, created_at);
        CREATE INDEX attachment_task_tags_tag_idx ON attachment_task_tags(tag_id);
      `)
      database
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?)')
        .run(new Date().toISOString())
    })()
  }

  const reminderMigration = database
    .prepare('SELECT version FROM schema_migrations WHERE version = 3')
    .get()
  if (!reminderMigration) {
    database.transaction(() => {
      database.exec(`
        ALTER TABLE reminder_notifications RENAME TO reminder_notifications_v2;

        CREATE TABLE reminder_notifications (
          id TEXT PRIMARY KEY,
          target_type TEXT NOT NULL CHECK (target_type IN ('temporaryItem', 'attachmentTask', 'subtask')),
          target_id TEXT NOT NULL,
          triggered_at TEXT NOT NULL,
          UNIQUE (target_type, target_id)
        );

        INSERT INTO reminder_notifications (id, target_type, target_id, triggered_at)
          SELECT id, 'temporaryItem', item_id, triggered_at FROM reminder_notifications_v2;

        DROP TABLE reminder_notifications_v2;
        CREATE INDEX reminder_notifications_target_idx
          ON reminder_notifications(target_type, target_id);
      `)
      database
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (3, ?)')
        .run(new Date().toISOString())
    })()
  }

  const themeMigration = database
    .prepare('SELECT version FROM schema_migrations WHERE version = 4')
    .get()
  if (!themeMigration) {
    database.transaction(() => {
      database
        .prepare(
          "INSERT INTO settings (key, value) VALUES ('theme', 'system') ON CONFLICT(key) DO NOTHING"
        )
        .run()
      database
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (4, ?)')
        .run(new Date().toISOString())
    })()
  }

  return database
}
