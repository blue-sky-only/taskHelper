import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createArchiveService } from './archives'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createTemporaryItemService } from './temporary-items'

describe('临时事项归档', () => {
  let database: Database.Database
  let groupId: string
  let itemId: string
  let archives: ReturnType<typeof createArchiveService>

  beforeEach(() => {
    database = createAppDatabase(':memory:')
    const group = createGroupService(database).create({ name: '工作' })
    if (!group.ok) throw new Error('测试分组应创建成功')
    groupId = group.data.id
    const item = createTemporaryItemService(database).create({
      groupId,
      title: '完成的事项',
      dueAt: '2026-10-28T09:00:00.000Z',
      reminderAt: null
    })
    if (!item.ok) throw new Error('测试事项应创建成功')
    itemId = item.data.id
    archives = createArchiveService(database)
  })

  afterEach(() => database.close())

  it('只列出已完成事项并可按分组筛选', () => {
    createTemporaryItemService(database).setCompleted({ id: itemId, completed: true })
    const other = createGroupService(database).create({ name: '个人' })
    if (!other.ok) throw new Error('测试分组应创建成功')
    const otherItem = createTemporaryItemService(database).create({
      groupId: other.data.id,
      title: '未完成事项',
      dueAt: '2026-10-29T09:00:00.000Z',
      reminderAt: null
    })
    if (!otherItem.ok) throw new Error('测试事项应创建成功')

    expect(archives.listTemporary()).toMatchObject({
      ok: true,
      data: [{ id: itemId, completedAt: expect.any(String) }]
    })
    expect(archives.listTemporary({ groupId: other.data.id })).toEqual({ ok: true, data: [] })
  })

  it('恢复归档事项后将其从归档移除', () => {
    createTemporaryItemService(database).setCompleted({ id: itemId, completed: true })

    expect(archives.restoreTemporary({ id: itemId })).toMatchObject({
      ok: true,
      data: { id: itemId, completedAt: null }
    })
    expect(archives.listTemporary()).toEqual({ ok: true, data: [] })
  })

  it('恢复不存在的事项时返回未找到错误', () => {
    expect(archives.restoreTemporary({ id: 'missing' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' }
    })
  })
})
