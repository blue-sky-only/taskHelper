import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createAttachmentTaskService } from './attachment-tasks'

describe('分组管理', () => {
  let database: Database.Database
  let groups: ReturnType<typeof createGroupService>

  beforeEach(() => {
    database = createAppDatabase(':memory:')
    groups = createGroupService(database)
  })

  afterEach(() => {
    database.close()
  })

  it('创建分组时清理首尾空格，并能读取创建结果', () => {
    const result = groups.create({ name: '  工作  ' })

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error('有效分组名称应创建成功')

    expect(result.data.name).toBe('工作')
    expect(result.data.id).not.toBe('')
    expect(groups.list()).toEqual({ ok: true, data: [result.data] })
  })

  it('拒绝空白分组名称', () => {
    expect(groups.create({ name: '   ' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(groups.list()).toEqual({ ok: true, data: [] })
  })

  it('按完整 ID 列表重排分组，新分组追加且拒绝不完整列表', () => {
    const first = groups.create({ name: '第一组' })
    const second = groups.create({ name: '第二组' })
    const third = groups.create({ name: '第三组' })
    if (!first.ok || !second.ok || !third.ok) throw new Error('测试分组应创建成功')

    expect(groups.reorder({ orderedIds: [third.data.id, first.data.id, second.data.id] })).toEqual({
      ok: true,
      data: undefined
    })
    const appended = groups.create({ name: '末尾组' })
    if (!appended.ok) throw new Error('新分组应创建成功')
    expect(groups.list()).toMatchObject({
      ok: true,
      data: [third, first, second, appended].map((result) => result.data)
    })
    expect(groups.reorder({ orderedIds: [first.data.id, second.data.id] })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(groups.reorder({ orderedIds: [first.data.id, first.data.id, second.data.id, third.data.id] })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
  })

  it('重命名不存在的分组时返回未找到错误', () => {
    expect(groups.rename({ id: 'missing-group', name: '新名称' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' }
    })
  })

  it('拒绝缺少分组编号的改名或删除请求', () => {
    expect(groups.rename({ id: '', name: '新名称' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(groups.delete({ id: '' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
  })

  it('更新已存在分组的名称', () => {
    const created = groups.create({ name: '工作' })
    if (!created.ok) throw new Error('有效分组名称应创建成功')

    const renamed = groups.rename({ id: created.data.id, name: '个人工作' })

    expect(renamed).toMatchObject({ ok: true, data: { id: created.data.id, name: '个人工作' } })
    expect(groups.list()).toMatchObject({
      ok: true,
      data: [{ id: created.data.id, name: '个人工作' }]
    })
  })

  it('删除空分组后不再出现在分组列表中', () => {
    const created = groups.create({ name: '临时分组' })
    if (!created.ok) throw new Error('有效分组名称应创建成功')

    expect(groups.delete({ id: created.data.id })).toEqual({ ok: true, data: undefined })
    expect(groups.list()).toEqual({ ok: true, data: [] })
  })

  it('只允许删除空分组', () => {
    const created = groups.create({ name: '工作' })
    if (!created.ok) throw new Error('有效分组名称应创建成功')

    database
      .prepare(
        `INSERT INTO temporary_items
          (id, group_id, title, due_at, reminder_at, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'item-1',
        created.data.id,
        '测试事项',
        '2026-10-28T09:00:00.000Z',
        null,
        null,
        '2026-10-27T09:00:00.000Z',
        '2026-10-27T09:00:00.000Z'
      )

    expect(groups.delete({ id: created.data.id })).toMatchObject({
      ok: false,
      error: { code: 'GROUP_NOT_EMPTY' }
    })
    expect(groups.list()).toMatchObject({
      ok: true,
      data: [{ id: created.data.id, name: '工作' }]
    })
  })

  it('附件分组中有附件任务时也不能删除', () => {
    const created = groups.create({ name: '项目' })
    if (!created.ok) throw new Error('有效分组名称应创建成功')
    const task = createAttachmentTaskService(database).create({
      groupId: created.data.id,
      title: '包装提案',
      introduction: '',
      content: '',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null,
      folderPath: '/tmp/taskhelper-groups-test'
    })
    if (!task.ok) throw new Error('有效附件任务应创建成功')

    let result: ReturnType<typeof groups.delete> | undefined
    expect(() => {
      result = groups.delete({ id: created.data.id })
    }).not.toThrow()
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'GROUP_NOT_EMPTY' }
    })
  })

  it('列出分组时给出未完成事项与附件任务数量，已完成与已归档不计入', () => {
    const created = groups.create({ name: '工作' })
    const empty = groups.create({ name: '生活' })
    if (!created.ok || !empty.ok) throw new Error('有效分组名称应创建成功')

    const insertItem = database.prepare(
      `INSERT INTO temporary_items
        (id, group_id, title, due_at, reminder_at, completed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    insertItem.run(
      'item-open',
      created.data.id,
      '未完成事项',
      '2026-10-28T09:00:00.000Z',
      null,
      null,
      '2026-10-27T09:00:00.000Z',
      '2026-10-27T09:00:00.000Z'
    )
    insertItem.run(
      'item-done',
      created.data.id,
      '已完成事项',
      '2026-10-28T09:00:00.000Z',
      null,
      '2026-10-28T10:00:00.000Z',
      '2026-10-27T09:00:00.000Z',
      '2026-10-28T10:00:00.000Z'
    )

    const taskService = createAttachmentTaskService(database)
    const task = taskService.create({
      groupId: created.data.id,
      title: '包装提案',
      introduction: '',
      content: '',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null,
      folderPath: '/tmp/taskhelper-groups-count-test'
    })
    if (!task.ok) throw new Error('有效附件任务应创建成功')
    const archived = taskService.create({
      groupId: created.data.id,
      title: '已归档任务',
      introduction: '',
      content: '',
      dueAt: '2026-11-04T10:00:00.000Z',
      reminderAt: null,
      folderPath: '/tmp/taskhelper-groups-count-archived-test'
    })
    if (!archived.ok) throw new Error('有效附件任务应创建成功')
    database
      .prepare('UPDATE attachment_tasks SET completed_at = ?, archived_at = ? WHERE id = ?')
      .run('2026-11-05T10:00:00.000Z', '2026-11-05T10:00:00.000Z', archived.data.id)

    const result = groups.listWithCounts()

    expect(result).toMatchObject({
      ok: true,
      data: [
        { id: created.data.id, name: '工作', pendingCount: 2 },
        { id: empty.data.id, name: '生活', pendingCount: 0 }
      ]
    })
  })
})
