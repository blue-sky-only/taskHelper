import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createTemporaryItemService } from './temporary-items'

describe('本机 SQLite 持久化', () => {
  let directory: string | undefined

  afterEach(() => {
    if (directory) rmSync(directory, { recursive: true, force: true })
    directory = undefined
  })

  it('关闭并重新打开数据库后保留分组与临时事项', () => {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-'))
    const filename = join(directory, 'taskhelper.sqlite')
    const firstRun = createAppDatabase(filename)
    const group = createGroupService(firstRun).create({ name: '本机资料' })
    if (!group.ok) throw new Error('有效分组应创建成功')
    const item = createTemporaryItemService(firstRun).create({
      groupId: group.data.id,
      title: '重启后继续处理',
      dueAt: '2026-10-29T09:00:00.000Z',
      reminderAt: null
    })
    if (!item.ok) throw new Error('有效事项应创建成功')
    const secondGroup = createGroupService(firstRun).create({ name: '生活' })
    if (!secondGroup.ok) throw new Error('第二个分组应创建成功')
    const secondItem = createTemporaryItemService(firstRun).create({
      groupId: group.data.id,
      title: '稍后处理',
      dueAt: '2026-10-30T10:00:00.000Z',
      reminderAt: null
    })
    if (!secondItem.ok) throw new Error('第二个事项应创建成功')
    expect(createGroupService(firstRun).reorder({ orderedIds: [secondGroup.data.id, group.data.id] }).ok).toBe(true)
    expect(
      createTemporaryItemService(firstRun).reorder({
        groupId: group.data.id,
        orderedIds: [secondItem.data.id, item.data.id]
      }).ok
    ).toBe(true)
    firstRun.close()

    const secondRun = createAppDatabase(filename)
    expect(createGroupService(secondRun).list()).toMatchObject({
      ok: true,
      data: [{ id: secondGroup.data.id, name: '生活' }, { id: group.data.id, name: '本机资料' }]
    })
    expect(createTemporaryItemService(secondRun).list({ groupId: group.data.id })).toMatchObject({
      ok: true,
      data: [{ id: secondItem.data.id, title: '稍后处理' }, { id: item.data.id, title: '重启后继续处理' }]
    })
    secondRun.close()
  })

  it('将 v1 数据库升级到附件任务、子任务、资料和标签结构并保留旧数据', () => {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-migration-'))
    const filename = join(directory, 'taskhelper.sqlite')
    const legacy = new Database(filename)
    legacy.pragma('foreign_keys = ON')
    legacy.exec(`
      CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
      INSERT INTO schema_migrations (version, applied_at) VALUES (1, '2026-10-27T00:00:00.000Z');
      CREATE TABLE groups (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE temporary_items (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE RESTRICT,
        title TEXT NOT NULL, due_at TEXT NOT NULL, reminder_at TEXT, completed_at TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE reminder_notifications (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL REFERENCES temporary_items(id) ON DELETE CASCADE,
        triggered_at TEXT NOT NULL
      );
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `)
    const group = { id: 'legacy-group' }
    const item = { id: 'legacy-item' }
    legacy
      .prepare('INSERT INTO groups (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(group.id, '既有分组', '2026-10-27T08:00:00.000Z', '2026-10-27T08:00:00.000Z')
    legacy
      .prepare(`INSERT INTO temporary_items
        (id, group_id, title, due_at, reminder_at, completed_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, NULL, NULL, ?, ?)`)
      .run(
        item.id,
        group.id,
        '既有临时事项',
        '2026-10-30T09:00:00.000Z',
        '2026-10-27T09:00:00.000Z',
        '2026-10-27T09:00:00.000Z'
      )
    legacy
      .prepare('INSERT INTO reminder_notifications (id, item_id, triggered_at) VALUES (?, ?, ?)')
      .run('legacy-notice', item.id, '2026-10-30T08:00:00.000Z')
    legacy.close()

    const upgraded = createAppDatabase(filename)
    const tables = upgraded
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>
    const versions = upgraded
      .prepare('SELECT version FROM schema_migrations ORDER BY version')
      .all() as Array<{ version: number }>

    expect(tables.map((table) => table.name)).toEqual(
      expect.arrayContaining([
        'attachment_tasks',
        'attachment_subtasks',
        'attachments',
        'tags',
        'attachment_task_tags',
        'temporary_item_tags',
        'attachment_subtask_tags',
        'countdowns',
        'focus_settings',
        'focus_active',
        'focus_sessions',
        'habits',
        'habit_check_ins',
        'task_links'
      ])
    )
    expect(versions.map(({ version }) => version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    for (const table of ['temporary_items', 'attachment_tasks', 'attachment_subtasks']) {
      expect(
        (upgraded.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map(
          ({ name }) => name
        )
      ).toContain('quadrant')
    }
    expect(() =>
      upgraded
        .prepare('UPDATE temporary_items SET quadrant = ? WHERE id = ?')
        .run('custom-quadrant', item.id)
    ).toThrow()
    expect(upgraded.prepare("SELECT value FROM settings WHERE key = 'theme'").get()).toEqual({
      value: 'system'
    })
    expect(
      upgraded
        .prepare('SELECT target_type, target_id FROM reminder_notifications WHERE id = ?')
        .get('legacy-notice')
    ).toEqual({ target_type: 'temporaryItem', target_id: item.id })
    expect(createGroupService(upgraded).list()).toMatchObject({
      ok: true,
      data: [{ id: group.id, name: '既有分组' }]
    })
    expect(createTemporaryItemService(upgraded).list({ groupId: group.id })).toMatchObject({
      ok: true,
      data: [{ id: item.id, title: '既有临时事项' }]
    })
    upgraded.close()
  })

  it('v1 库中同一事项存在多条提醒记录时升级仍能完成', () => {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-migration-duplicate-'))
    const filename = join(directory, 'taskhelper.sqlite')
    const legacy = new Database(filename)
    legacy.pragma('foreign_keys = ON')
    legacy.exec(`
      CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
      INSERT INTO schema_migrations (version, applied_at) VALUES (1, '2026-10-27T00:00:00.000Z');
      CREATE TABLE groups (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE temporary_items (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE RESTRICT,
        title TEXT NOT NULL, due_at TEXT NOT NULL, reminder_at TEXT, completed_at TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE reminder_notifications (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL REFERENCES temporary_items(id) ON DELETE CASCADE,
        triggered_at TEXT NOT NULL
      );
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `)
    legacy
      .prepare('INSERT INTO groups (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run('legacy-group', '既有分组', '2026-10-27T08:00:00.000Z', '2026-10-27T08:00:00.000Z')
    legacy
      .prepare(
        `INSERT INTO temporary_items
        (id, group_id, title, due_at, reminder_at, completed_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, NULL, NULL, ?, ?)`
      )
      .run(
        'legacy-item',
        'legacy-group',
        '既有临时事项',
        '2026-10-30T09:00:00.000Z',
        '2026-10-27T09:00:00.000Z',
        '2026-10-27T09:00:00.000Z'
      )
    legacy
      .prepare('INSERT INTO reminder_notifications (id, item_id, triggered_at) VALUES (?, ?, ?)')
      .run('legacy-notice-1', 'legacy-item', '2026-10-30T08:00:00.000Z')
    legacy
      .prepare('INSERT INTO reminder_notifications (id, item_id, triggered_at) VALUES (?, ?, ?)')
      .run('legacy-notice-2', 'legacy-item', '2026-10-30T09:00:00.000Z')
    legacy.close()

    const upgraded = createAppDatabase(filename)

    const notices = upgraded
      .prepare(
        'SELECT id, target_type, target_id, triggered_at FROM reminder_notifications ORDER BY id'
      )
      .all()
    expect(notices).toEqual([
      {
        id: 'legacy-notice-1',
        target_type: 'temporaryItem',
        target_id: 'legacy-item',
        triggered_at: '2026-10-30T08:00:00.000Z'
      }
    ])
    upgraded.close()
  })

  it('创建链接资料表并在删除所属附件任务时级联清理', () => {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-task-links-migration-'))
    const database = createAppDatabase(join(directory, 'taskhelper.sqlite'))
    const group = createGroupService(database).create({ name: '项目' })
    if (!group.ok) throw new Error('有效分组应创建成功')

    database
      .prepare(
        `INSERT INTO attachment_tasks
          (id, group_id, title, introduction, content, due_at, reminder_at, completed_at, archived_at, folder_path, created_at, updated_at)
         VALUES (?, ?, ?, '', '', ?, NULL, NULL, NULL, ?, ?, ?)`
      )
      .run(
        'link-task',
        group.data.id,
        '参考资料',
        '2026-11-14T09:00:00.000Z',
        join(directory, 'task'),
        '2026-11-13T09:00:00.000Z',
        '2026-11-13T09:00:00.000Z'
      )
    database
      .prepare(
        `INSERT INTO task_links (id, task_id, title, url, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'link-1',
        'link-task',
        '项目文档',
        'https://example.com',
        '',
        '2026-11-13T09:00:00.000Z',
        '2026-11-13T09:00:00.000Z'
      )

    database.prepare('DELETE FROM attachment_tasks WHERE id = ?').run('link-task')

    expect(database.prepare('SELECT id FROM task_links').all()).toEqual([])
    database.close()
  })
})
