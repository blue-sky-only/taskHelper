import Database from 'better-sqlite3'
import type { IpcMain } from 'electron'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTaskHelperApi } from '../shared/api'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { registerGroupIpcHandlers } from './ipc/groups'

describe('分组主进程接口', () => {
  let database: Database.Database

  beforeEach(() => {
    database = createAppDatabase(':memory:')
  })

  afterEach(() => {
    database.close()
  })

  it('通过 preload API 创建并查询分组', async () => {
    const handlers = new Map<string, (event: unknown, input?: unknown) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (event: unknown, input?: unknown) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>

    registerGroupIpcHandlers(ipcMain, createGroupService(database))
    const api = createTaskHelperApi(async (channel, ...args) => {
      const handler = handlers.get(channel)
      if (!handler) throw new Error(`缺少 IPC 处理器：${channel}`)
      return handler({}, args[0])
    })

    const created = await api.groups.create({ name: '  家庭  ' })

    expect(created).toMatchObject({ ok: true, data: { name: '家庭' } })
    expect(await api.groups.list()).toMatchObject({ ok: true, data: [{ name: '家庭' }] })
  })
})
