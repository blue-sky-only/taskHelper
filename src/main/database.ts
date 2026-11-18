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

  const orderingMigration = database
    .prepare('SELECT version FROM schema_migrations WHERE version = 5')
    .get()
  if (!orderingMigration) {
    database.transaction(() => {
      database.exec(`
        ALTER TABLE groups ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE temporary_items ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE attachment_tasks ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
      `)

      const assignOrder = (table: 'groups' | 'temporary_items' | 'attachment_tasks'): void => {
        const groups = table === 'groups'
        const rows = groups
          ? (database.prepare('SELECT id FROM groups ORDER BY created_at, id').all() as Array<{id: string}>)
          : (database
              .prepare(`SELECT id FROM ${table} ORDER BY group_id, due_at, created_at, id`)
              .all() as Array<{id: string; group_id: string}>)
        const update = database.prepare(`UPDATE ${table} SET sort_order = ? WHERE id = ?`)
        if (groups) {
          rows.forEach((row, index) => update.run(index, row.id))
          return
        }
        let groupId: string | undefined
        let index = 0
        for (const row of rows as Array<{id: string; group_id: string}>) {
          if (row.group_id !== groupId) {
            groupId = row.group_id
            index = 0
          }
          update.run(index++, row.id)
        }
      }
      assignOrder('groups')
      assignOrder('temporary_items')
      assignOrder('attachment_tasks')
      database
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (5, ?)')
        .run(new Date().toISOString())
    })()
  }

  const quadrantMigration = database
    .prepare('SELECT version FROM schema_migrations WHERE version = 6')
    .get()
  if (!quadrantMigration) {
    database.transaction(() => {
      database.exec(`
        ALTER TABLE temporary_items ADD COLUMN quadrant TEXT
          CHECK (quadrant IS NULL OR quadrant IN ('urgentImportant', 'importantNotUrgent', 'notImportantUrgent', 'notImportantNotUrgent'));
        ALTER TABLE attachment_tasks ADD COLUMN quadrant TEXT
          CHECK (quadrant IS NULL OR quadrant IN ('urgentImportant', 'importantNotUrgent', 'notImportantUrgent', 'notImportantNotUrgent'));
        ALTER TABLE attachment_subtasks ADD COLUMN quadrant TEXT
          CHECK (quadrant IS NULL OR quadrant IN ('urgentImportant', 'importantNotUrgent', 'notImportantUrgent', 'notImportantNotUrgent'));

        CREATE TABLE temporary_item_tags (
          item_id TEXT NOT NULL REFERENCES temporary_items(id) ON DELETE CASCADE,
          tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
          PRIMARY KEY (item_id, tag_id)
        );
        CREATE TABLE attachment_subtask_tags (
          subtask_id TEXT NOT NULL REFERENCES attachment_subtasks(id) ON DELETE CASCADE,
          tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
          PRIMARY KEY (subtask_id, tag_id)
        );
        CREATE INDEX temporary_item_tags_tag_idx ON temporary_item_tags(tag_id);
        CREATE INDEX attachment_subtask_tags_tag_idx ON attachment_subtask_tags(tag_id);
      `)
      database
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (6, ?)')
        .run(new Date().toISOString())
    })()
  }

  const countdownMigration = database
    .prepare('SELECT version FROM schema_migrations WHERE version = 7')
    .get()
  if (!countdownMigration) {
    database.transaction(() => {
      database.exec(`
        CREATE TABLE countdowns (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          target_date TEXT NOT NULL,
          yearly INTEGER NOT NULL CHECK (yearly IN (0, 1)),
          note TEXT NOT NULL DEFAULT '',
          style TEXT NOT NULL CHECK (style IN ('ocean', 'sunrise', 'forest', 'plum', 'graphite')),
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `)
      database
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (7, ?)')
        .run(new Date().toISOString())
    })()
  }

  const focusMigration = database
    .prepare('SELECT version FROM schema_migrations WHERE version = 8')
    .get()
  if (!focusMigration) {
    database.transaction(() => {
      database.exec(`
        CREATE TABLE focus_settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          focus_minutes INTEGER NOT NULL DEFAULT 25 CHECK (focus_minutes BETWEEN 1 AND 180),
          break_minutes INTEGER NOT NULL DEFAULT 5 CHECK (break_minutes BETWEEN 1 AND 60)
        );
        INSERT INTO focus_settings (id, focus_minutes, break_minutes) VALUES (1, 25, 5);

        CREATE TABLE focus_active (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          session_id TEXT NOT NULL UNIQUE,
          phase TEXT NOT NULL CHECK (phase IN ('focus', 'break')),
          status TEXT NOT NULL CHECK (status IN ('running', 'paused')),
          duration_ms INTEGER NOT NULL CHECK (duration_ms > 0),
          elapsed_ms INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_ms >= 0),
          started_at TEXT NOT NULL,
          resumed_at TEXT,
          deadline_at TEXT,
          target_type TEXT CHECK (target_type IS NULL OR target_type IN ('temporaryItem', 'attachmentTask', 'subtask')),
          target_id TEXT,
          target_title TEXT,
          target_group_name TEXT,
          parent_task_title TEXT
        );

        CREATE TABLE focus_sessions (
          id TEXT PRIMARY KEY,
          started_at TEXT NOT NULL,
          ended_at TEXT NOT NULL,
          duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 60),
          completed INTEGER NOT NULL CHECK (completed IN (0, 1)),
          target_type TEXT CHECK (target_type IS NULL OR target_type IN ('temporaryItem', 'attachmentTask', 'subtask')),
          target_id TEXT,
          target_title TEXT,
          target_group_name TEXT,
          parent_task_title TEXT
        );
        CREATE INDEX focus_sessions_started_idx ON focus_sessions(started_at DESC);
      `)
      database
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (8, ?)')
        .run(new Date().toISOString())
    })()
  }

  const habitMigration = database
    .prepare('SELECT version FROM schema_migrations WHERE version = 9')
    .get()
  if (!habitMigration) {
    database.transaction(() => {
      database.exec(`
        CREATE TABLE habits (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          icon TEXT NOT NULL,
          color TEXT NOT NULL,
          days_of_week TEXT NOT NULL,
          time_slot TEXT NOT NULL CHECK (time_slot IN ('morning', 'afternoon', 'evening', 'other')),
          archived_at TEXT,
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE habit_check_ins (
          id TEXT PRIMARY KEY,
          habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
          date TEXT NOT NULL,
          created_at TEXT NOT NULL,
          UNIQUE(habit_id, date)
        );
        CREATE INDEX habit_check_ins_date_idx ON habit_check_ins(date, habit_id);
        CREATE INDEX habits_active_order_idx ON habits(archived_at, time_slot, sort_order);
      `)
      database
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (9, ?)')
        .run(new Date().toISOString())
    })()
  }

  const taskLinkMigration = database
    .prepare('SELECT version FROM schema_migrations WHERE version = 10')
    .get()
  if (!taskLinkMigration) {
    database.transaction(() => {
      database.exec(`
        CREATE TABLE task_links (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL REFERENCES attachment_tasks(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          url TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX task_links_task_idx ON task_links(task_id, created_at, id);
      `)
      database
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (10, ?)')
        .run(new Date().toISOString())
    })()
  }

  const notificationStateMigration = database
    .prepare('SELECT version FROM schema_migrations WHERE version = 11')
    .get()
  if (!notificationStateMigration) {
    database.transaction(() => {
      database.exec(`
        ALTER TABLE reminder_notifications ADD COLUMN read_at TEXT;
        ALTER TABLE reminder_notifications ADD COLUMN dismissed_at TEXT;
      `)
      database
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (11, ?)')
        .run(new Date().toISOString())
    })()
  }

  return database
}
