import Database from 'better-sqlite3'
import type { IpcMain } from 'electron'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTaskHelperApi } from '../shared/api'
import { createAppDatabase } from './database'
import { registerTaskHelperIpcHandlers } from './ipc'

describe('TaskHelper preload 与主进程业务接口', () => {
  let database: Database.Database

  beforeEach(() => {
    database = createAppDatabase(':memory:')
  })
  afterEach(() => database.close())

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
})
