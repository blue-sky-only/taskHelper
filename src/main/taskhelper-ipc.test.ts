import Database from 'better-sqlite3'
import type { IpcMain } from 'electron'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

  it('通过类型化 preload 与统一 IPC 创建、查询和排序倒数日', async () => {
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

    const created = await api.countdowns.create({
      title: '生日',
      targetDate: '2026-12-01',
      yearly: true,
      style: 'ocean'
    })
    if (!created.ok) throw new Error('有效倒数日应创建成功')
    expect(await api.countdowns.list()).toMatchObject({ ok: true, data: [{ title: '生日' }] })
    expect(await api.countdowns.reorder({ orderedIds: [created.data.id] })).toEqual({
      ok: true,
      data: undefined
    })
  })

  it('通过类型化 preload 与统一 IPC 读取和设置专注状态', async () => {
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

    expect(await api.focus.getState()).toMatchObject({
      ok: true,
      data: { settings: { focusMinutes: 25, breakMinutes: 5 }, active: null }
    })
    expect(await api.focus.setDurations({ focusMinutes: 30, breakMinutes: 10 })).toEqual({
      ok: true,
      data: { focusMinutes: 30, breakMinutes: 10 }
    })
  })

  it('通过统一 IPC 创建习惯并记录本地日期打卡', async () => {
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
    const created = await api.habits.create({
      name: '阅读',
      icon: '📚',
      color: '#368A82',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      timeSlot: 'evening'
    })
    if (!created.ok) throw new Error('习惯应创建成功')
    expect(
      await api.habits.toggleCheckIn({ habitId: created.data.id, date: '2026-10-30' })
    ).toMatchObject({ ok: true, data: { date: '2026-10-30' } })
    expect(
      await api.habits.listCheckIns({ startDate: '2026-10-30', endDate: '2026-10-31' })
    ).toMatchObject({ ok: true, data: [{ habitId: created.data.id }] })
  })

  it('注册统一四象限查询、象限更新和跨类型标签接口', () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    registerTaskHelperIpcHandlers(ipcMain, database)

    expect([...handlers.keys()]).toEqual(
      expect.arrayContaining([
        'quadrants:list',
        'quadrants:set',
        'tags:list-for-target',
        'tags:set-for-target'
      ])
    )
  })

  it('四象限查询只返回已分类的未完成临时事项', async () => {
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
    const group = await api.groups.create({ name: '象限查询' })
    if (!group.ok) throw new Error('分组应创建成功')
    const assigned = await api.temporaryItems.create({
      groupId: group.data.id,
      title: '已分类事项',
      dueAt: '2026-11-01T10:00:00.000Z',
      reminderAt: null
    })
    const unassigned = await api.temporaryItems.create({
      groupId: group.data.id,
      title: '未分类事项',
      dueAt: '2026-11-02T10:00:00.000Z',
      reminderAt: null
    })
    if (!assigned.ok || !unassigned.ok) throw new Error('事项应创建成功')
    database
      .prepare('UPDATE temporary_items SET quadrant = ? WHERE id = ?')
      .run('urgentImportant', assigned.data.id)
    database
      .prepare('UPDATE temporary_items SET quadrant = ? WHERE id = ?')
      .run('importantNotUrgent', unassigned.data.id)
    await api.temporaryItems.setCompleted({ id: unassigned.data.id, completed: true })

    const matrixApi = api as unknown as {
      quadrants?: {
        list(input: Record<string, unknown>): Promise<unknown>
      }
    }
    expect(await matrixApi.quadrants?.list({})).toMatchObject({
      ok: true,
      data: [
        {
          id: assigned.data.id,
          targetType: 'temporaryItem',
          groupId: group.data.id,
          groupName: '象限查询',
          title: '已分类事项',
          quadrant: 'urgentImportant',
          completedAt: null
        }
      ]
    })
  })

  it('将 Finder 的 text/uri-list 剪贴板解析为本机文件路径与文件名', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    registerTaskHelperIpcHandlers(ipcMain, database, {
      clipboard: {
        read: async () => [
          {
            types: ['text/plain', 'text/uri-list'],
            getType: async () =>
              new Blob([
                '# Finder files\r\nfile:///tmp/Finder%20%E8%B5%84%E6%96%99.md\r\nhttps://example.com/not-a-file'
              ])
          }
        ]
      }
    } as never)
    const api = createTaskHelperApi(async (channel, ...args) => {
      const handler = handlers.get(channel)
      if (!handler) throw new Error(`缺少 IPC 处理器：${channel}`)
      return handler({}, ...args)
    })

    await expect(api.files.readClipboardFiles()).resolves.toEqual({
      ok: true,
      data: [{ name: 'Finder 资料.md', path: '/tmp/Finder 资料.md' }]
    })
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
      data: {
        launchAtLogin: false,
        lastSelectedGroupId: null,
        attachmentRootDirectory: null,
        theme: 'system'
      }
    })
    expect(await api.settings.setTheme({ theme: 'dark' })).toMatchObject({
      ok: true,
      data: { theme: 'dark' }
    })
    expect(await api.settings.get()).toMatchObject({ ok: true, data: { theme: 'dark' } })
    expect(await api.settings.setLaunchAtLogin({ enabled: true })).toEqual({
      ok: true,
      data: {
        launchAtLogin: true,
        lastSelectedGroupId: null,
        attachmentRootDirectory: null,
        theme: 'dark'
      }
    })
    expect(await api.settings.setLastSelectedGroup({ groupId: group.data.id })).toMatchObject({
      ok: true,
      data: { lastSelectedGroupId: group.data.id }
    })
    expect(await api.reminders.listNotifications()).toEqual({ ok: true, data: [] })
  })

  it('任务说明文件无法更新时仍将已保存的子任务作为成功返回并附上警告', async () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'taskhelper-ipc-markdown-warning-'))
    const rootPath = join(temporaryDirectory, 'attachments')
    mkdirSync(rootPath)
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    registerTaskHelperIpcHandlers(ipcMain, database, {
      attachmentFiles: {
        chooseRootDirectory: async () => rootPath,
        chooseFiles: async () => [],
        openPath: async () => '',
        showItemInFolder: () => undefined
      }
    })
    const api = createTaskHelperApi(async (channel, ...args) => {
      const handler = handlers.get(channel)
      if (!handler) throw new Error(`缺少 IPC 处理器：${channel}`)
      return handler({}, ...args)
    })
    await api.files.chooseRootDirectory()
    const group = await api.groups.create({ name: '说明同步异常' })
    if (!group.ok) throw new Error('分组应创建成功')
    const task = await api.attachmentTasks.create({
      groupId: group.data.id,
      title: '文件夹损坏的任务',
      introduction: '',
      content: '',
      dueAt: '2026-11-12T09:00:00.000Z',
      reminderAt: null
    })
    if (!task.ok) throw new Error('附件任务应创建成功')
    const invalidFolder = join(temporaryDirectory, '不是文件夹')
    writeFileSync(invalidFolder, '占用路径')
    database
      .prepare('UPDATE attachment_tasks SET folder_path = ? WHERE id = ?')
      .run(invalidFolder, task.data.id)

    const subtask = await api.subtasks.create({
      taskId: task.data.id,
      title: '已保存子任务',
      dueAt: '2026-11-13T09:00:00.000Z',
      reminderAt: null
    })

    expect(subtask).toMatchObject({ ok: true, warning: expect.stringContaining('任务数据已保存') })
    expect(
      database.prepare('SELECT title FROM attachment_subtasks WHERE task_id = ?').get(task.data.id)
    ).toEqual({ title: '已保存子任务' })
  })

  it('通过 preload 和 IPC 保存事项顺序并查询全局日历', async () => {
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

    const group = await api.groups.create({ name: '排序与日历' })
    if (!group.ok) throw new Error('测试分组应创建成功')
    const first = await api.temporaryItems.create({
      groupId: group.data.id,
      title: '第一项',
      dueAt: '2026-10-30T09:00:00.000Z',
      reminderAt: null
    })
    const second = await api.temporaryItems.create({
      groupId: group.data.id,
      title: '第二项',
      dueAt: '2026-10-29T09:00:00.000Z',
      reminderAt: null
    })
    if (!first.ok || !second.ok) throw new Error('测试事项应创建成功')

    expect(
      await api.temporaryItems.reorder({
        groupId: group.data.id,
        orderedIds: [second.data.id, first.data.id]
      })
    ).toEqual({ ok: true, data: undefined })
    expect(await api.temporaryItems.list({ groupId: group.data.id })).toMatchObject({
      ok: true,
      data: [{ id: second.data.id }, { id: first.data.id }]
    })
    expect(
      await api.calendar.list({
        startAt: '2026-10-28T00:00:00.000Z',
        endAt: '2026-11-01T00:00:00.000Z'
      })
    ).toMatchObject({
      ok: true,
      data: [
        { id: second.data.id, groupName: '排序与日历' },
        { id: first.data.id, groupName: '排序与日历' }
      ]
    })
  })

  it('通过类型化 preload 和 IPC 将临时事项直接转换为附件任务', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'taskhelper-conversion-ipc-'))
    const rootPath = join(temporaryDirectory, '附件')
    mkdirSync(rootPath)
    registerTaskHelperIpcHandlers(ipcMain, database, {
      attachmentFiles: {
        chooseRootDirectory: async () => rootPath,
        chooseFiles: async () => [],
        openPath: async () => '',
        showItemInFolder: () => undefined
      }
    })
    const api = createTaskHelperApi(async (channel, ...args) => {
      const handler = handlers.get(channel)
      if (!handler) throw new Error(`缺少 IPC 处理器：${channel}`)
      return handler({}, ...args)
    })
    const group = await api.groups.create({ name: '转换测试' })
    if (!group.ok) throw new Error('分组应创建成功')
    await api.files.chooseRootDirectory()
    const item = await api.temporaryItems.create({
      groupId: group.data.id,
      title: '临时标题',
      dueAt: '2026-11-12T09:30:00.000Z',
      reminderAt: null
    })
    const tag = await api.tags.create({ name: '整理', color: '#368A82' })
    if (!item.ok || !tag.ok) throw new Error('临时事项和标签应创建成功')

    const converted = await api.temporaryItems.convertToAttachmentTask({
      id: item.data.id,
      title: '转换后的标题',
      dueAt: '2026-11-13T10:00:00.000Z',
      reminderAt: '2026-11-13T09:00:00.000Z',
      tagIds: [tag.data.id],
      quadrant: 'importantNotUrgent'
    })

    expect(converted).toMatchObject({
      ok: true,
      data: {
        groupId: group.data.id,
        title: '转换后的标题',
        folderPath: expect.stringContaining(rootPath),
        introduction: '',
        content: ''
      }
    })
    expect(await api.temporaryItems.list({ groupId: group.data.id })).toEqual({
      ok: true,
      data: []
    })
    if (!converted.ok) throw new Error('转换应成功')
    expect(
      await api.tags.listForTarget({ targetType: 'attachmentTask', targetId: converted.data.id })
    ).toMatchObject({ ok: true, data: [{ id: tag.data.id }] })
    expect(
      await api.quadrants.list({ targetType: 'attachmentTask', groupId: group.data.id })
    ).toMatchObject({ ok: true, data: [{ id: converted.data.id, quadrant: 'importantNotUrgent' }] })
    expect(readFileSync(join(converted.data.folderPath, '任务说明.md'), 'utf8')).toContain(
      '# 转换后的标题'
    )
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
      data: {
        launchAtLogin: false,
        lastSelectedGroupId: null,
        attachmentRootDirectory: null,
        theme: 'system'
      }
    })
  })

  it('Windows 未确认登录启动设置时提供 Windows 对应的系统指引', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    registerTaskHelperIpcHandlers(ipcMain, database, {
      platform: 'win32',
      launchAtLogin: { get: () => false, set: () => false }
    })
    const api = createTaskHelperApi(async (channel, ...args) =>
      handlers.get(channel)?.({}, ...args)
    )

    expect(await api.settings.setLaunchAtLogin({ enabled: true })).toMatchObject({
      ok: false,
      error: {
        code: 'INTERNAL',
        message: 'Windows 未确认登录启动设置，请检查系统设置中的启动应用。'
      }
    })
  })

  it('通过 preload IPC 创建附件任务和子任务，并执行归档恢复', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'taskhelper-ipc-'))
    const rootPath = join(temporaryDirectory, '附件')
    mkdirSync(rootPath)
    registerTaskHelperIpcHandlers(ipcMain, database, {
      attachmentFiles: {
        chooseRootDirectory: async () => rootPath,
        chooseFiles: async () => [],
        openPath: async () => '',
        showItemInFolder: () => undefined
      }
    })
    const api = createTaskHelperApi(async (channel, ...args) => {
      const handler = handlers.get(channel)
      if (!handler) throw new Error(`缺少 IPC 处理器：${channel}`)
      return handler({}, ...args)
    })
    const group = await api.groups.create({ name: '客户项目' })
    if (!group.ok) throw new Error('分组应创建成功')
    expect(await api.files.chooseRootDirectory()).toMatchObject({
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
    const markdownPath = join(task.data.folderPath, '任务说明.md')
    expect(readFileSync(markdownPath, 'utf8')).toContain('# 客户提案')
    const subtask = await api.subtasks.create({
      taskId: task.data.id,
      title: '整理参考资料',
      dueAt: '2026-11-02T10:00:00.000Z',
      reminderAt: null
    })
    expect(subtask).toMatchObject({ ok: true, data: { taskId: task.data.id } })
    if (!subtask.ok) throw new Error('子任务应创建成功')
    expect(readFileSync(markdownPath, 'utf8')).toContain('整理参考资料')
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

  it('通过系统文件接口选择资料目录、复制资料并打开文件及任务文件夹', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'taskhelper-files-ipc-'))
    const rootPath = join(temporaryDirectory, '资料')
    mkdirSync(rootPath)
    const sourcePath = join(temporaryDirectory, '客户要求.jpg')
    writeFileSync(sourcePath, '原始内容')
    const openedPaths: string[] = []
    const revealedPaths: string[] = []
    registerTaskHelperIpcHandlers(ipcMain, database, {
      attachmentFiles: {
        chooseRootDirectory: async () => rootPath,
        chooseFiles: async () => [sourcePath],
        openPath: async (path) => {
          openedPaths.push(path)
          return ''
        },
        showItemInFolder: (path) => revealedPaths.push(path)
      }
    })
    const api = createTaskHelperApi(async (channel, ...args) => {
      const handler = handlers.get(channel)
      if (!handler) throw new Error(`缺少 IPC 处理器：${channel}`)
      return handler({}, ...args)
    })
    const group = await api.groups.create({ name: '工作' })
    if (!group.ok) throw new Error('分组应创建成功')
    expect(await api.files.chooseRootDirectory()).toMatchObject({
      ok: true,
      data: { attachmentRootDirectory: rootPath }
    })
    const task = await api.attachmentTasks.create({
      groupId: group.data.id,
      title: '需求资料',
      introduction: '',
      content: '',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null
    })
    if (!task.ok) throw new Error('任务应创建成功')
    const imported = await api.files.chooseAndAddToTask({ taskId: task.data.id })
    expect(imported).toMatchObject({
      ok: true,
      data: { canceled: false, added: [{ fileName: '客户要求.jpg' }], failed: [] }
    })
    expect(readFileSync(join(task.data.folderPath, '任务说明.md'), 'utf8')).toContain(
      '[客户要求.jpg](files/客户要求.jpg)'
    )
    const attachments = await api.files.list({ taskId: task.data.id })
    expect(attachments).toMatchObject({ ok: true, data: [{ fileName: '客户要求.jpg' }] })
    if (!attachments.ok) throw new Error('任务资料列表应读取成功')
    expect(await api.files.previewImage({ id: attachments.data[0].id })).toMatchObject({
      ok: true,
      data: { dataUrl: `data:image/jpeg;base64,${Buffer.from('原始内容').toString('base64')}` }
    })
    expect(await api.files.open({ id: attachments.data[0].id })).toEqual({
      ok: true,
      data: undefined
    })
    expect(await api.files.openTaskFolder({ taskId: task.data.id })).toEqual({
      ok: true,
      data: undefined
    })
    expect(openedPaths).toHaveLength(1)
    expect(openedPaths[0]).toContain('客户要求.jpg')
    expect(revealedPaths).toEqual([task.data.folderPath])
    expect(await api.files.showInFolder({ id: attachments.data[0].id })).toEqual({
      ok: true,
      data: undefined
    })
    expect(revealedPaths[1]).toBe(openedPaths[0])
    expect(await api.files.remove({ id: attachments.data[0].id })).toEqual({
      ok: true,
      data: undefined
    })
    expect(await api.files.list({ taskId: task.data.id })).toEqual({ ok: true, data: [] })
    expect(readFileSync(sourcePath, 'utf8')).toBe('原始内容')
    expect(readFileSync(join(task.data.folderPath, '任务说明.md'), 'utf8')).not.toContain(
      '客户要求.jpg'
    )

    const missingSource = join(temporaryDirectory, '之后丢失.txt')
    writeFileSync(missingSource, '原始内容')
    const missingImport = await api.files.addPathsToTask({
      taskId: task.data.id,
      paths: [missingSource]
    })
    if (!missingImport.ok) throw new Error('第二份资料应复制成功')
    const missingAttachment = missingImport.data.added[0]
    rmSync(join(task.data.folderPath, missingAttachment.relativePath))

    expect(await api.files.remove({ id: missingAttachment.id })).toEqual({
      ok: true,
      data: undefined
    })
    expect(await api.files.list({ taskId: task.data.id })).toEqual({ ok: true, data: [] })
    expect(readFileSync(join(task.data.folderPath, '任务说明.md'), 'utf8')).not.toContain(
      '之后丢失.txt'
    )

    const inaccessibleSource = join(temporaryDirectory, '目录不可用.txt')
    writeFileSync(inaccessibleSource, '原始内容')
    const inaccessibleImport = await api.files.addPathsToTask({
      taskId: task.data.id,
      paths: [inaccessibleSource]
    })
    if (!inaccessibleImport.ok) throw new Error('第三份资料应复制成功')
    const inaccessibleAttachment = inaccessibleImport.data.added[0]
    rmSync(task.data.folderPath, { recursive: true })

    expect(await api.files.remove({ id: inaccessibleAttachment.id })).toEqual({
      ok: true,
      data: undefined
    })
    expect(await api.files.list({ taskId: task.data.id })).toEqual({ ok: true, data: [] })
  })

  it('通过 preload 接收拖放文件路径并同步附件任务说明', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'taskhelper-drop-ipc-'))
    const rootPath = join(temporaryDirectory, '附件')
    const sourcePath = join(temporaryDirectory, '补充说明.pdf')
    mkdirSync(rootPath)
    writeFileSync(sourcePath, 'PDF 内容')
    registerTaskHelperIpcHandlers(ipcMain, database, {
      attachmentFiles: {
        chooseRootDirectory: async () => rootPath,
        chooseFiles: async () => null,
        openPath: async () => '',
        showItemInFolder: () => undefined
      }
    })
    const api = createTaskHelperApi(
      async (channel, ...args) => {
        const handler = handlers.get(channel)
        if (!handler) throw new Error(`缺少 IPC 处理器：${channel}`)
        return handler({}, ...args)
      },
      undefined,
      () => sourcePath
    )
    const group = await api.groups.create({ name: '拖放测试' })
    if (!group.ok) throw new Error('分组应创建成功')
    expect(await api.files.chooseRootDirectory()).toMatchObject({
      ok: true,
      data: { attachmentRootDirectory: rootPath }
    })
    const task = await api.attachmentTasks.create({
      groupId: group.data.id,
      title: '拖放任务',
      introduction: '',
      content: '',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null
    })
    if (!task.ok) throw new Error('附件任务应创建成功')

    const added = await api.files.addDroppedToTask({
      taskId: task.data.id,
      files: [new File(['PDF 内容'], '补充说明.pdf')]
    })

    expect(added).toMatchObject({
      ok: true,
      data: { canceled: false, added: [{ fileName: '补充说明.pdf' }], failed: [] }
    })
    expect(readFileSync(join(task.data.folderPath, '任务说明.md'), 'utf8')).toContain(
      '[补充说明.pdf](files/补充说明.pdf)'
    )
  })

  it('通过 preload 管理全局标签并确认删除不影响附件任务', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'taskhelper-tags-ipc-'))
    const rootPath = join(temporaryDirectory, '附件')
    mkdirSync(rootPath)
    registerTaskHelperIpcHandlers(ipcMain, database, {
      attachmentFiles: {
        chooseRootDirectory: async () => rootPath,
        chooseFiles: async () => null,
        openPath: async () => '',
        showItemInFolder: () => undefined
      }
    })
    const api = createTaskHelperApi(async (channel, ...args) => {
      const handler = handlers.get(channel)
      if (!handler) throw new Error(`缺少 IPC 处理器：${channel}`)
      return handler({}, ...args)
    })
    const group = await api.groups.create({ name: '标签测试' })
    if (!group.ok) throw new Error('分组应创建成功')
    await api.files.chooseRootDirectory()
    const task = await api.attachmentTasks.create({
      groupId: group.data.id,
      title: '标签关联测试',
      introduction: '',
      content: '',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null
    })
    if (!task.ok) throw new Error('附件任务应创建成功')
    const created = await api.tags.create({ name: '客户', color: '#368a82' })
    if (!created.ok) throw new Error('标签应创建成功')

    expect(
      await api.attachmentTasks.setTags({ taskId: task.data.id, tagIds: [created.data.id] })
    ).toMatchObject({
      ok: true,
      data: [{ id: created.data.id, name: '客户', color: '#368A82' }]
    })
    expect(await api.tags.rename({ id: created.data.id, name: '客户支持' })).toMatchObject({
      ok: true,
      data: { name: '客户支持' }
    })
    expect(await api.tags.listForTask({ taskId: task.data.id })).toMatchObject({
      ok: true,
      data: [{ id: created.data.id, name: '客户支持' }]
    })
    expect(await api.tags.delete({ id: created.data.id })).toEqual({ ok: true, data: undefined })
    expect(await api.tags.listForTask({ taskId: task.data.id })).toEqual({ ok: true, data: [] })
    expect(await api.attachmentTasks.get({ id: task.data.id })).toMatchObject({
      ok: true,
      data: { title: '标签关联测试' }
    })
  })

  it('通过 IPC 打开有效的网络链接，并拒绝未知链接或危险协议', async () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'taskhelper-link-open-ipc-'))
    const rootPath = join(temporaryDirectory, 'attachments')
    mkdirSync(rootPath)
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const openExternal = vi.fn(async () => undefined)
    const ipcMain = {
      handle(channel: string, handler: (...args: unknown[]) => unknown): void {
        handlers.set(channel, handler)
      }
    } as unknown as Pick<IpcMain, 'handle'>
    registerTaskHelperIpcHandlers(ipcMain, database, {
      attachmentFiles: {
        chooseRootDirectory: async () => rootPath,
        chooseFiles: async () => [],
        openPath: async () => '',
        showItemInFolder: () => undefined
      },
      openExternal
    })
    const api = createTaskHelperApi(async (channel, ...args) => {
      const handler = handlers.get(channel)
      if (!handler) throw new Error(`缺少 IPC 处理器：${channel}`)
      return handler({}, ...args)
    })
    await api.files.chooseRootDirectory()
    const group = await api.groups.create({ name: '链接资料' })
    if (!group.ok) throw new Error('分组应创建成功')
    const task = await api.attachmentTasks.create({
      groupId: group.data.id,
      title: '网页参考',
      introduction: '',
      content: '',
      dueAt: '2026-11-14T09:00:00.000Z',
      reminderAt: null
    })
    if (!task.ok) throw new Error('附件任务应创建成功')
    const link = await api.taskLinks.create({
      taskId: task.data.id,
      title: '产品主页',
      url: 'https://example.com/product'
    })
    if (!link.ok) throw new Error('有效链接应创建成功')
    expect(readFileSync(join(task.data.folderPath, '任务说明.md'), 'utf8')).toContain(
      '[产品主页](https://example.com/product)'
    )

    const updatedLink = await api.taskLinks.update({
      id: link.data.id,
      title: '新版产品主页',
      url: 'https://example.com/new-product',
      note: '更新后的参考'
    })
    if (!updatedLink.ok) throw new Error('有效链接应更新成功')
    expect(readFileSync(join(task.data.folderPath, '任务说明.md'), 'utf8')).toContain(
      '[新版产品主页](https://example.com/new-product)'
    )
    expect(readFileSync(join(task.data.folderPath, '任务说明.md'), 'utf8')).toContain(
      '备注：更新后的参考'
    )

    expect(await api.taskLinks.open({ id: link.data.id })).toEqual({ ok: true, data: undefined })
    expect(openExternal).toHaveBeenCalledWith('https://example.com/new-product')
    expect(await api.taskLinks.open({ id: 'missing-link' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' }
    })

    database
      .prepare(
        `INSERT INTO task_links (id, task_id, title, url, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, '', ?, ?)`
      )
      .run(
        'unsafe-link',
        task.data.id,
        '危险链接',
        'javascript:alert(1)',
        new Date().toISOString(),
        new Date().toISOString()
      )
    expect(await api.taskLinks.open({ id: 'unsafe-link' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(openExternal).toHaveBeenCalledOnce()
    database.prepare('DELETE FROM task_links WHERE id = ?').run('unsafe-link')

    expect(await api.taskLinks.remove({ id: link.data.id })).toEqual({ ok: true, data: undefined })
    expect(readFileSync(join(task.data.folderPath, '任务说明.md'), 'utf8')).not.toContain(
      '新版产品主页'
    )

    const linkWithWarning = await api.taskLinks.create({
      taskId: task.data.id,
      title: '需要警告的链接',
      url: 'https://example.com/warning'
    })
    if (!linkWithWarning.ok) throw new Error('有效链接应创建成功')
    const invalidFolder = join(temporaryDirectory, '不是文件夹')
    writeFileSync(invalidFolder, '占用路径')
    database
      .prepare('UPDATE attachment_tasks SET folder_path = ? WHERE id = ?')
      .run(invalidFolder, task.data.id)
    expect(
      await api.taskLinks.update({
        id: linkWithWarning.data.id,
        title: '已保存但说明同步失败',
        url: 'https://example.com/warning',
        note: ''
      })
    ).toMatchObject({ ok: true, warning: expect.stringContaining('任务数据已保存') })
    expect(await api.taskLinks.list({ taskId: task.data.id })).toMatchObject({
      ok: true,
      data: [{ title: '已保存但说明同步失败' }]
    })
  })
})
