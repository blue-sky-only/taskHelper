import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createAttachmentTaskService } from './attachment-tasks'
import { createAttachmentSubtaskService } from './attachment-subtasks'

describe('附件任务与一层子任务', () => {
  let directory: string | undefined

  afterEach(() => {
    if (directory) rmSync(directory, { recursive: true, force: true })
    directory = undefined
  })

  function fixture(): {
    database: ReturnType<typeof createAppDatabase>
    groupId: string
    folderPath: string
  } {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-attachment-task-'))
    const database = createAppDatabase(join(directory, 'taskhelper.sqlite'))
    const group = createGroupService(database).create({ name: '项目' })
    if (!group.ok) throw new Error('有效分组应创建成功')
    return { database, groupId: group.data.id, folderPath: join(directory, 'tasks', 'task-1') }
  }

  it('创建任务并按所属分组列出，标题和截止时间为必填', () => {
    const { database, groupId, folderPath } = fixture()
    const tasks = createAttachmentTaskService(database)
    const created = tasks.create({
      id: 'task-fixed',
      groupId,
      title: '新版包装提案',
      introduction: '准备提案资料',
      content: '先整理参考稿',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null,
      folderPath
    })

    expect(created).toMatchObject({
      ok: true,
      data: {
        id: 'task-fixed',
        groupId,
        title: '新版包装提案',
        introduction: '准备提案资料',
        content: '先整理参考稿',
        dueAt: '2026-11-03T10:00:00.000Z',
        folderPath,
        completedAt: null,
        archivedAt: null
      }
    })
    expect(tasks.list({ groupId })).toMatchObject({ ok: true, data: [{ title: '新版包装提案' }] })
    expect(
      tasks.create({
        groupId,
        title: ' ',
        introduction: '',
        content: '',
        dueAt: '',
        reminderAt: null,
        folderPath: join(directory!, 'invalid')
      })
    ).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    database.close()
  })

  it('重排未归档附件任务，完成任务可排序且恢复任务追加到末尾', () => {
    const { database, groupId, folderPath } = fixture()
    const tasks = createAttachmentTaskService(database)
    const create = (id: string, dueAt: string): ReturnType<typeof tasks.create> =>
      tasks.create({
        id,
        groupId,
        title: id,
        introduction: '',
        content: '',
        dueAt,
        reminderAt: null,
        folderPath: `${folderPath}-${id}`
      })
    const first = create('sort-1', '2026-11-03T10:00:00.000Z')
    const second = create('sort-2', '2026-11-01T10:00:00.000Z')
    const third = create('sort-3', '2026-11-02T10:00:00.000Z')
    if (!first.ok || !second.ok || !third.ok) throw new Error('附件任务应创建成功')
    tasks.setCompleted({ id: second.data.id, completed: true })

    expect(tasks.reorder({ groupId, orderedIds: [third.data.id, first.data.id, second.data.id] })).toEqual({
      ok: true,
      data: undefined
    })
    expect(tasks.list({ groupId })).toMatchObject({
      ok: true,
      data: [{ id: third.data.id }, { id: first.data.id }, { id: second.data.id }]
    })

    tasks.setCompleted({ id: first.data.id, completed: true })
    expect(tasks.archive({ id: first.data.id }).ok).toBe(true)
    expect(tasks.reorder({ groupId, orderedIds: [third.data.id, first.data.id, second.data.id] })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    const restored = tasks.restore({ id: first.data.id })
    if (!restored.ok) throw new Error('附件任务应恢复成功')
    expect(tasks.list({ groupId })).toMatchObject({
      ok: true,
      data: [{ id: third.data.id }, { id: second.data.id }, { id: first.data.id }]
    })
    database.close()
  })

  it('任务和所有子任务完成前拒绝归档；完成后可归档并恢复到未归档列表', () => {
    const { database, groupId, folderPath } = fixture()
    const tasks = createAttachmentTaskService(database)
    const subtasks = createAttachmentSubtaskService(database)
    const created = tasks.create({
      groupId,
      title: '准备交付',
      introduction: '',
      content: '',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null,
      folderPath
    })
    if (!created.ok) throw new Error('有效附件任务应创建成功')
    const taskId = created.data.id
    const subtask = subtasks.create({
      taskId,
      title: '整理附件',
      dueAt: '2026-11-02T09:00:00.000Z',
      reminderAt: null
    })
    if (!subtask.ok) throw new Error('有效子任务应创建成功')

    expect(tasks.archive({ id: taskId })).toMatchObject({
      ok: false,
      error: { code: 'NOT_READY' }
    })
    subtasks.setCompleted({ id: subtask.data.id, completed: true })
    expect(tasks.archive({ id: taskId })).toMatchObject({
      ok: false,
      error: { code: 'NOT_READY' }
    })
    tasks.setCompleted({ id: taskId, completed: true })
    const archived = tasks.archive({ id: taskId })
    expect(archived).toMatchObject({ ok: true, data: { archivedAt: expect.any(String) } })
    expect(tasks.list({ groupId })).toMatchObject({ ok: true, data: [] })
    expect(tasks.list({ groupId, includeArchived: true })).toMatchObject({
      ok: true,
      data: [{ id: taskId, folderPath }]
    })

    const restored = tasks.restore({ id: taskId })
    expect(restored).toMatchObject({ ok: true, data: { completedAt: null, archivedAt: null } })
    expect(tasks.list({ groupId })).toMatchObject({ ok: true, data: [{ id: taskId }] })
    expect(subtasks.list({ taskId })).toMatchObject({
      ok: true,
      data: [{ completedAt: expect.any(String) }]
    })
    database.close()
  })

  it('恢复附件任务时按所属分组追加排序，不受其它分组的排序值影响', () => {
    const { database, groupId, folderPath } = fixture()
    const tasks = createAttachmentTaskService(database)
    const otherGroup = createGroupService(database).create({ name: '其它' })
    if (!otherGroup.ok) throw new Error('有效分组应创建成功')

    const createTask = (id: string, targetGroupId: string, title: string) => {
      const created = tasks.create({
        id,
        groupId: targetGroupId,
        title,
        introduction: '',
        content: '',
        dueAt: '2026-11-03T10:00:00.000Z',
        reminderAt: null,
        folderPath: join(directory!, 'tasks', id)
      })
      if (!created.ok) throw new Error('有效附件任务应创建成功')
      return created.data.id
    }

    const firstId = createTask('task-a1', groupId, '分组内第一项')
    createTask('task-a2', groupId, '分组内第二项')
    for (let index = 0; index < 5; index += 1)
      createTask(`task-b${index}`, otherGroup.data.id, `其它分组${index}`)

    tasks.setCompleted({ id: firstId, completed: true })
    expect(tasks.archive({ id: firstId }).ok).toBe(true)

    // 归档后本分组剩余任务的最大排序值，恢复时应追加到它的下一位。
    const groupMaxBeforeRestore = (
      database
        .prepare(
          'SELECT MAX(sort_order) AS value FROM attachment_tasks WHERE group_id = ? AND archived_at IS NULL'
        )
        .get(groupId) as { value: number }
    ).value

    expect(tasks.restore({ id: firstId }).ok).toBe(true)

    const restoredOrder = (
      database.prepare('SELECT sort_order FROM attachment_tasks WHERE id = ?').get(firstId) as {
        sort_order: number
      }
    ).sort_order
    expect(restoredOrder).toBe(groupMaxBeforeRestore + 1)
    database.close()
  })

  it('子任务只能归属有效附件任务并可独立编辑、完成和删除', () => {
    const { database, groupId, folderPath } = fixture()
    const tasks = createAttachmentTaskService(database)
    const created = tasks.create({
      groupId,
      title: '产品发布',
      introduction: '',
      content: '',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null,
      folderPath
    })
    if (!created.ok) throw new Error('有效附件任务应创建成功')
    const subtasks = createAttachmentSubtaskService(database)
    const subtask = subtasks.create({
      taskId: created.data.id,
      title: '完成清单',
      dueAt: '2026-11-02T09:00:00.000Z',
      reminderAt: null
    })
    if (!subtask.ok) throw new Error('有效子任务应创建成功')

    expect(
      subtasks.update({
        id: subtask.data.id,
        title: '完成发布清单',
        dueAt: '2026-11-02T10:00:00.000Z',
        reminderAt: '2026-11-02T09:30:00.000Z'
      })
    ).toMatchObject({
      ok: true,
      data: { title: '完成发布清单', reminderAt: '2026-11-02T09:30:00.000Z' }
    })
    expect(subtasks.setCompleted({ id: subtask.data.id, completed: true })).toMatchObject({
      ok: true,
      data: { completedAt: expect.any(String) }
    })
    expect(subtasks.delete({ id: subtask.data.id })).toMatchObject({ ok: true, data: undefined })
    expect(subtasks.list({ taskId: created.data.id })).toMatchObject({ ok: true, data: [] })
    expect(
      subtasks.create({
        taskId: 'missing-task',
        title: '孤立子任务',
        dueAt: '2026-11-02T09:00:00.000Z',
        reminderAt: null
      })
    ).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
    database.close()
  })
})
