import Database from 'better-sqlite3'
import type { IpcMain } from 'electron'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTaskHelperApi } from '../shared/api'
import { createAppDatabase } from './database'
import { registerTaskHelperIpcHandlers } from './ipc'

describe('TaskHelper preload 与主进程业务接口', () => {
  let database: Database.Database
  let temporaryDirectory: string | undefined

  beforeEach(() => {
    database = createAppDatabase(':memory:')
  })
  afterEach(() => {
    database.close()
    if (temporaryDirectory) rmSync(temporaryDirectory, { recursive: true, force: true })
    temporaryDirectory = undefined
  })

  it('从事项创建、完成、归档到恢复保持状态一致', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    registerTaskHelperIpcHandlers(ipcMain, database)

    const api = createTaskHelperApi(async (channel, ...args) => {
      const handler = handlers.get(channel)
      if (!handler) throw new Error(`缺少 IPC 处理器：${channel}`)
      return handler({}, ...args)
    })

    const group = await api.groups.create({ name: '工作' })
    if (!group.ok) throw new Error('分组应创建成功')
    const item = await api.temporaryItems.create({
      groupId: group.data.id,
      title: '交付报告',
      dueAt: '2026-10-28T09:00:00.000Z',
      reminderAt: null
    })
    if (!item.ok) throw new Error('事项应创建成功')

    expect(
      await api.temporaryItems.setCompleted({ id: item.data.id, completed: true })
    ).toMatchObject({
      ok: true,
      data: { completedAt: expect.any(String) }
    })
    expect(await api.archives.listTemporary()).toMatchObject({
      ok: true,
      data: [{ id: item.data.id }]
    })
    expect(await api.archives.restoreTemporary({ id: item.data.id })).toMatchObject({
      ok: true,
      data: { id: item.data.id, completedAt: null }
    })
    expect(await api.archives.listTemporary()).toEqual({ ok: true, data: [] })
    expect(await api.settings.get()).toEqual({
      ok: true,
      data: { launchAtLogin: false, lastSelectedGroupId: null, attachmentRootDirectory: null }
    })
    expect(await api.settings.setLaunchAtLogin({ enabled: true })).toEqual({
      ok: true,
      data: { launchAtLogin: true, lastSelectedGroupId: null, attachmentRootDirectory: null }
    })
    expect(await api.settings.setLastSelectedGroup({ groupId: group.data.id })).toMatchObject({
      ok: true,
      data: { lastSelectedGroupId: group.data.id }
    })
    expect(await api.reminders.listNotifications()).toEqual({ ok: true, data: [] })
  })

  it('macOS 未确认登录启动设置时向界面返回失败', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    registerTaskHelperIpcHandlers(ipcMain, database, {
      launchAtLogin: { get: () => false, set: () => false }
    })
    const api = createTaskHelperApi(async (channel, ...args) =>
      handlers.get(channel)?.({}, ...args)
    )

    expect(await api.settings.setLaunchAtLogin({ enabled: true })).toMatchObject({
      ok: false,
      error: { code: 'INTERNAL' }
    })
    expect(await api.settings.get()).toEqual({
      ok: true,
      data: { launchAtLogin: false, lastSelectedGroupId: null, attachmentRootDirectory: null }
    })
  })

  it('通过 preload IPC 创建附件任务和子任务，并执行归档恢复', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    registerTaskHelperIpcHandlers(ipcMain, database)
    const api = createTaskHelperApi(async (channel, ...args) => {
      const handler = handlers.get(channel)
      if (!handler) throw new Error(`缺少 IPC 处理器：${channel}`)
      return handler({}, ...args)
    })
    const group = await api.groups.create({ name: '客户项目' })
    if (!group.ok) throw new Error('分组应创建成功')
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'taskhelper-ipc-'))
    const rootPath = join(temporaryDirectory, '附件')
    mkdirSync(rootPath)
    expect(await api.settings.setAttachmentRootDirectory({ path: rootPath })).toMatchObject({
      ok: true,
      data: { attachmentRootDirectory: rootPath }
    })

    const task = await api.attachmentTasks.create({
      groupId: group.data.id,
      title: '客户提案',
      introduction: '汇总资料',
      content: '准备方案',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null
    })
    expect(task).toMatchObject({
      ok: true,
      data: {
        groupId: group.data.id,
        title: '客户提案',
        folderPath: expect.stringContaining(rootPath)
      }
    })
    if (!task.ok) throw new Error('附件任务应创建成功')
    const subtask = await api.subtasks.create({
      taskId: task.data.id,
      title: '整理参考资料',
      dueAt: '2026-11-02T10:00:00.000Z',
      reminderAt: null
    })
    expect(subtask).toMatchObject({ ok: true, data: { taskId: task.data.id } })
    if (!subtask.ok) throw new Error('子任务应创建成功')
    expect(await api.attachmentTasks.archive({ id: task.data.id })).toMatchObject({
      ok: false,
      error: { code: 'NOT_READY' }
    })
    await api.subtasks.setCompleted({ id: subtask.data.id, completed: true })
    await api.attachmentTasks.setCompleted({ id: task.data.id, completed: true })
    expect(await api.attachmentTasks.archive({ id: task.data.id })).toMatchObject({
      ok: true,
      data: { archivedAt: expect.any(String) }
    })
    expect(await api.attachmentTasks.list({ groupId: group.data.id })).toEqual({
      ok: true,
      data: []
    })
    expect(await api.attachmentTasks.restore({ id: task.data.id })).toMatchObject({
      ok: true,
      data: { completedAt: null, archivedAt: null, folderPath: task.data.folderPath }
    })
  })
})
