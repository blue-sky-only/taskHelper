import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createAttachmentStorageService } from './attachment-storage'
import { createAttachmentWorkflow } from './attachment-workflow'

describe('附件任务主进程工作流', () => {
  let directory: string | undefined

  afterEach(() => {
    if (directory) rmSync(directory, { recursive: true, force: true })
    directory = undefined
  })

  function fixture(): {
    database: ReturnType<typeof createAppDatabase>
    groupId: string
    rootPath: string
    storage: ReturnType<typeof createAttachmentStorageService>
    workflow: ReturnType<typeof createAttachmentWorkflow>
  } {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-workflow-'))
    const database = createAppDatabase(join(directory, 'taskhelper.sqlite'))
    const group = createGroupService(database).create({ name: '产品' })
    if (!group.ok) throw new Error('有效分组应创建成功')
    const rootPath = join(directory, '任务资料')
    mkdirSync(rootPath)
    const storage = createAttachmentStorageService(database)
    const workflow = createAttachmentWorkflow(database, storage)
    return { database, groupId: group.data.id, rootPath, storage, workflow }
  }

  it('未配置资料根目录时不创建任务；配置后由主进程创建目录并维护任务子任务', async () => {
    const { database, groupId, rootPath, storage, workflow } = fixture()
    const input = {
      groupId,
      title: '网页改版',
      introduction: '整理页面资料',
      content: '先完成导航结构',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null
    }

    expect(await workflow.create(input)).toMatchObject({
      ok: false,
      error: { code: 'ROOT_NOT_SET' }
    })
    expect(workflow.list({ groupId })).toEqual({ ok: true, data: [] })

    await storage.setRootDirectory({ path: rootPath })
    const created = await workflow.create(input)
    expect(created).toMatchObject({
      ok: true,
      data: { groupId, title: '网页改版', folderPath: expect.stringContaining(rootPath) }
    })
    if (!created.ok) throw new Error('配置根目录后附件任务应创建成功')
    const subtask = workflow.subtasks.create({
      taskId: created.data.id,
      title: '完成导航',
      dueAt: '2026-11-02T10:00:00.000Z',
      reminderAt: null
    })
    expect(subtask).toMatchObject({ ok: true, data: { taskId: created.data.id } })
    expect(workflow.get({ id: created.data.id })).toMatchObject({
      ok: true,
      data: { title: '网页改版', folderPath: created.data.folderPath }
    })
    database.close()
  })

  it('将附件任务顺序调整委托给任务服务', () => {
    const { database, groupId, workflow } = fixture()
    expect(workflow.reorder({ groupId, orderedIds: [] })).toEqual({ ok: true, data: undefined })
    database.close()
  })
})
