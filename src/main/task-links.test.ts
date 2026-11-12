import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createAttachmentTaskService } from './attachment-tasks'
import { createTaskLinksService } from './task-links'

describe('附件任务网络链接资料', () => {
  let directory: string | undefined

  afterEach(() => {
    if (directory) rmSync(directory, { recursive: true, force: true })
    directory = undefined
  })

  function fixture(): {
    database: ReturnType<typeof createAppDatabase>
    taskId: string
  } {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-task-links-'))
    const database = createAppDatabase(join(directory, 'taskhelper.sqlite'))
    const group = createGroupService(database).create({ name: '项目' })
    if (!group.ok) throw new Error('有效分组应创建成功')
    const task = createAttachmentTaskService(database).create({
      id: 'link-task',
      groupId: group.data.id,
      title: '参考资料整理',
      introduction: '',
      content: '',
      dueAt: '2026-11-14T09:00:00.000Z',
      reminderAt: null,
      folderPath: join(directory, 'task')
    })
    if (!task.ok) throw new Error('有效附件任务应创建成功')
    return { database, taskId: task.data.id }
  }

  it('创建、查询、编辑和删除链接资料', () => {
    const { database, taskId } = fixture()
    const links = createTaskLinksService(database)
    const created = links.create({
      taskId,
      title: '产品说明',
      url: 'https://example.com/product',
      note: '功能参考'
    })
    if (!created.ok) throw new Error('有效链接应创建成功')
    expect(links.get({ id: created.data.id })).toEqual(created)

    expect(links.list({ taskId })).toMatchObject({
      ok: true,
      data: [
        {
          id: created.data.id,
          taskId,
          title: '产品说明',
          url: 'https://example.com/product',
          note: '功能参考'
        }
      ]
    })

    const updated = links.update({
      id: created.data.id,
      title: '新版产品说明',
      url: 'https://example.com/new-product',
      note: ''
    })
    expect(updated).toMatchObject({
      ok: true,
      data: {
        id: created.data.id,
        title: '新版产品说明',
        url: 'https://example.com/new-product',
        note: ''
      }
    })
    expect(links.remove({ id: created.data.id })).toEqual({ ok: true, data: undefined })
    expect(links.list({ taskId })).toEqual({ ok: true, data: [] })
    database.close()
  })

  it('拒绝空标题、空地址、无效地址和非 HTTP(S) 协议', () => {
    const { database, taskId } = fixture()
    const links = createTaskLinksService(database)

    for (const input of [
      { title: ' ', url: 'https://example.com' },
      { title: '说明', url: ' ' },
      { title: '说明', url: 'not a url' },
      { title: '说明', url: 'file:///tmp/private.txt' },
      { title: '说明', url: 'javascript:alert(1)' }
    ]) {
      expect(links.create({ taskId, ...input })).toMatchObject({
        ok: false,
        error: { code: 'VALIDATION' }
      })
    }
    expect(links.list({ taskId })).toEqual({ ok: true, data: [] })
    database.close()
  })

  it('任务或链接不存在时返回未找到错误', () => {
    const { database } = fixture()
    const links = createTaskLinksService(database)

    expect(
      links.create({ taskId: 'missing-task', title: '说明', url: 'https://example.com' })
    ).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
    expect(
      links.update({ id: 'missing-link', title: '说明', url: 'https://example.com', note: '' })
    ).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
    expect(links.remove({ id: 'missing-link' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' }
    })
    expect(links.list({ taskId: 'missing-task' })).toEqual({ ok: true, data: [] })
    database.close()
  })
})
