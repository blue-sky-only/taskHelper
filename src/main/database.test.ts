import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
    firstRun.close()

    const secondRun = createAppDatabase(filename)
    expect(createGroupService(secondRun).list()).toMatchObject({
      ok: true,
      data: [{ id: group.data.id, name: '本机资料' }]
    })
    expect(createTemporaryItemService(secondRun).list({ groupId: group.data.id })).toMatchObject({
      ok: true,
      data: [{ id: item.data.id, title: '重启后继续处理' }]
    })
    secondRun.close()
  })

  it('将 v1 数据库升级到附件任务、子任务、资料和标签结构并保留旧数据', () => {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-migration-'))
    const filename = join(directory, 'taskhelper.sqlite')
    const legacy = createAppDatabase(filename)
    const group = createGroupService(legacy).create({ name: '既有分组' })
    if (!group.ok) throw new Error('有效分组应创建成功')
    const item = createTemporaryItemService(legacy).create({
      groupId: group.data.id,
      title: '既有临时事项',
      dueAt: '2026-10-30T09:00:00.000Z',
      reminderAt: null
    })
    if (!item.ok) throw new Error('有效临时事项应创建成功')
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
        'attachment_task_tags'
      ])
    )
    expect(versions.map(({ version }) => version)).toEqual([1, 2])
    expect(createGroupService(upgraded).list()).toMatchObject({
      ok: true,
      data: [{ id: group.data.id, name: '既有分组' }]
    })
    expect(createTemporaryItemService(upgraded).list({ groupId: group.data.id })).toMatchObject({
      ok: true,
      data: [{ id: item.data.id, title: '既有临时事项' }]
    })
    upgraded.close()
  })
})
