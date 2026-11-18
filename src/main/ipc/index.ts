import type { IpcMain } from 'electron'
import type Database from 'better-sqlite3'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createArchiveService } from '../archives'
import { createCalendarService } from '../calendar'
import { createCountdownService } from '../countdowns'
import { createFocusService } from '../focus'
import { createHabitService } from '../habits'
import { createQuadrantService } from '../quadrants'
import { createAttachmentWorkflow } from '../attachment-workflow'
import { createAttachmentStorageService } from '../attachment-storage'
import { createGroupService, type Result } from '../groups'
import { createReminderService, type ReminderScheduler } from '../reminders'
import { createSettingsService } from '../settings'
import { createTaskMarkdownService } from '../task-markdown'
import { createTaskLinksService } from '../task-links'
import { createTagService } from '../tags'
import { createTemporaryItemService } from '../temporary-items'
import { registerGroupIpcHandlers } from './groups'

type IpcRegistry = Pick<IpcMain, 'handle'>

export interface IpcIntegrations {
  platform?: NodeJS.Platform
  reminderScheduler?: ReminderScheduler
  onNotificationsChanged?: () => void
  launchAtLogin?: { get(): boolean; set(enabled: boolean): boolean }
  attachmentFiles?: {
    chooseRootDirectory(): Promise<string | null>
    chooseFiles(): Promise<string[] | null>
    openPath(path: string): Promise<string>
    showItemInFolder(path: string): void
  }
  openExternal?: (url: string) => Promise<void>
  clipboard?: Pick<Electron.Clipboard, 'read'>
}

export function registerTaskHelperIpcHandlers(
  ipcMain: IpcRegistry,
  database: Database.Database,
  integrations: IpcIntegrations = {}
): void {
  registerGroupIpcHandlers(ipcMain, createGroupService(database))
  const items = createTemporaryItemService(database)
  const countdowns = createCountdownService(database)
  const focus = createFocusService(database)
  const habits = createHabitService(database)
  const calendar = createCalendarService(database)
  const quadrants = createQuadrantService(database)
  const archives = createArchiveService(database)
  const reminders = createReminderService(database, integrations.onNotificationsChanged)
  const settings = createSettingsService(database)
  const attachmentStorage = createAttachmentStorageService(database)
  const attachmentWorkflow = createAttachmentWorkflow(database, attachmentStorage)
  const taskMarkdown = createTaskMarkdownService(database)
  const taskLinks = createTaskLinksService(database)
  const tags = createTagService(database)

  async function syncTaskMarkdown<T>(result: Result<T>, taskId: string): Promise<Result<T>> {
    if (!result.ok) return result
    const generated = await taskMarkdown.write({ taskId })
    if (!generated.ok) {
      console.error(`附件任务 ${taskId} 已保存，但任务说明文件更新失败：${generated.error.message}`)
      return {
        ...result,
        warning: `任务数据已保存，但任务说明文件更新失败：${generated.error.message}`
      }
    }
    return result
  }

  ipcMain.handle('temporary-items:list', (_event, input) =>
    items.list((input ?? {}) as { groupId: string })
  )
  ipcMain.handle('countdowns:list', () => countdowns.list())
  ipcMain.handle('countdowns:create', (_event, input) => countdowns.create(input))
  ipcMain.handle('countdowns:update', (_event, input) => countdowns.update(input))
  ipcMain.handle('countdowns:delete', (_event, input) => countdowns.delete(input))
  ipcMain.handle('countdowns:reorder', (_event, input) => countdowns.reorder(input))
  ipcMain.handle('focus:get-state', () => focus.getState())
  ipcMain.handle('focus:get-targets', () => focus.getTargets())
  ipcMain.handle('focus:start', (_event, input) => focus.start(input ?? {}))
  ipcMain.handle('focus:start-break', () => focus.startBreak())
  ipcMain.handle('focus:pause', () => focus.pause())
  ipcMain.handle('focus:resume', () => focus.resume())
  ipcMain.handle('focus:finish', () => focus.finish())
  ipcMain.handle('focus:set-durations', (_event, input) => focus.setDurations(input ?? {}))
  ipcMain.handle('focus:list-sessions', (_event, input) => focus.listSessions(input ?? {}))
  ipcMain.handle('focus:get-stats', (_event, input) => focus.getStats(input ?? {}))
  ipcMain.handle('habits:list', (_event, input) => habits.list(input ?? {}))
  ipcMain.handle('habits:create', (_event, input) => habits.create(input ?? {}))
  ipcMain.handle('habits:update', (_event, input) => habits.update(input ?? {}))
  ipcMain.handle('habits:archive', (_event, input) => habits.archive(input ?? {}))
  ipcMain.handle('habits:restore', (_event, input) => habits.restore(input ?? {}))
  ipcMain.handle('habits:delete', (_event, input) => habits.delete(input ?? {}))
  ipcMain.handle('habits:reorder', (_event, input) => habits.reorder(input ?? {}))
  ipcMain.handle('habits:list-check-ins', (_event, input) => habits.listCheckIns(input ?? {}))
  ipcMain.handle('habits:toggle-check-in', (_event, input) => habits.toggleCheckIn(input ?? {}))
  ipcMain.handle('habits:get-stats', (_event, input) => habits.getStats(input ?? {}))
  ipcMain.handle('calendar:list', (_event, input) =>
    calendar.list((input ?? {}) as { startAt: string; endAt: string })
  )
  ipcMain.handle('quadrants:list', (_event, input) =>
    quadrants.list((input ?? {}) as Parameters<typeof quadrants.list>[0])
  )
  ipcMain.handle('quadrants:set', (_event, input) =>
    quadrants.set((input ?? {}) as Parameters<typeof quadrants.set>[0])
  )
  ipcMain.handle('temporary-items:reorder', (_event, input) =>
    items.reorder((input ?? {}) as { groupId: string; orderedIds: string[] })
  )
  ipcMain.handle('temporary-items:create', (_event, input) => {
    const result = items.create((input ?? {}) as Parameters<typeof items.create>[0])
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result
  })
  ipcMain.handle('temporary-items:update', (_event, input) => {
    const result = items.update((input ?? {}) as Parameters<typeof items.update>[0])
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result
  })
  ipcMain.handle('temporary-items:convert-to-attachment-task', async (_event, input) => {
    const request = (input ?? {}) as {
      id: string
      title: string
      dueAt: string
      reminderAt: string | null
      tagIds: string[]
      quadrant: Parameters<typeof quadrants.set>[0]['quadrant']
    }
    const result = await attachmentWorkflow.convertTemporaryItem({
      itemId: request.id,
      title: request.title,
      dueAt: request.dueAt,
      reminderAt: request.reminderAt,
      tagIds: request.tagIds,
      quadrant: request.quadrant
    })
    if (!result.ok) return result
    integrations.reminderScheduler?.refresh()
    const markdown = await taskMarkdown.write({ taskId: result.data.id })
    if (!markdown.ok)
      console.error(
        `附件任务 ${result.data.id} 已转换，但任务说明文件更新失败：${markdown.error.message}`
      )
    return result
  })
  ipcMain.handle('temporary-items:delete', (_event, input) => {
    const result = items.delete((input ?? {}) as { id: string })
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result
  })
  ipcMain.handle('temporary-items:set-completed', (_event, input) => {
    const result = items.setCompleted((input ?? {}) as { id: string; completed: boolean })
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result
  })
  ipcMain.handle('attachment-tasks:list', (_event, input) =>
    attachmentWorkflow.list((input ?? {}) as { groupId: string; includeArchived?: boolean })
  )
  ipcMain.handle('attachment-tasks:reorder', (_event, input) =>
    attachmentWorkflow.reorder((input ?? {}) as { groupId: string; orderedIds: string[] })
  )
  ipcMain.handle('attachment-tasks:get', (_event, input) =>
    attachmentWorkflow.get((input ?? {}) as { id: string })
  )
  ipcMain.handle('attachment-tasks:create', async (_event, input) => {
    const result = await attachmentWorkflow.create(
      (input ?? {}) as Parameters<typeof attachmentWorkflow.create>[0]
    )
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result.ok ? syncTaskMarkdown(result, result.data.id) : result
  })
  ipcMain.handle('attachment-tasks:update', async (_event, input) => {
    const result = attachmentWorkflow.update(
      (input ?? {}) as Parameters<typeof attachmentWorkflow.update>[0]
    )
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result.ok ? syncTaskMarkdown(result, result.data.id) : result
  })
  ipcMain.handle('attachment-tasks:set-completed', async (_event, input) => {
    const result = attachmentWorkflow.setCompleted(
      (input ?? {}) as { id: string; completed: boolean }
    )
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result.ok ? syncTaskMarkdown(result, result.data.id) : result
  })
  ipcMain.handle('attachment-tasks:archive', async (_event, input) => {
    const result = attachmentWorkflow.archive((input ?? {}) as { id: string })
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result.ok ? syncTaskMarkdown(result, result.data.id) : result
  })
  ipcMain.handle('attachment-tasks:restore', async (_event, input) => {
    const result = attachmentWorkflow.restore((input ?? {}) as { id: string })
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result.ok ? syncTaskMarkdown(result, result.data.id) : result
  })
  ipcMain.handle('attachment-tasks:tags:set', (_event, input) =>
    tags.setForTask((input ?? {}) as { taskId: string; tagIds: string[] })
  )
  ipcMain.handle('tags:list', () => tags.list())
  ipcMain.handle('tags:create', (_event, input) =>
    tags.create((input ?? {}) as { name: string; color: string })
  )
  ipcMain.handle('tags:rename', (_event, input) =>
    tags.rename((input ?? {}) as { id: string; name: string })
  )
  ipcMain.handle('tags:delete', (_event, input) => tags.delete((input ?? {}) as { id: string }))
  ipcMain.handle('tags:list-for-task', (_event, input) =>
    tags.listForTask((input ?? {}) as { taskId: string })
  )
  ipcMain.handle('tags:list-for-target', (_event, input) =>
    tags.listForTarget((input ?? {}) as Parameters<typeof tags.listForTarget>[0])
  )
  ipcMain.handle('tags:set-for-target', (_event, input) =>
    tags.setForTarget((input ?? {}) as Parameters<typeof tags.setForTarget>[0])
  )
  ipcMain.handle('subtasks:list', (_event, input) =>
    attachmentWorkflow.subtasks.list((input ?? {}) as { taskId: string })
  )
  ipcMain.handle('subtasks:create', async (_event, input) => {
    const result = attachmentWorkflow.subtasks.create(
      (input ?? {}) as Parameters<typeof attachmentWorkflow.subtasks.create>[0]
    )
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result.ok ? syncTaskMarkdown(result, result.data.taskId) : result
  })
  ipcMain.handle('subtasks:update', async (_event, input) => {
    const result = attachmentWorkflow.subtasks.update(
      (input ?? {}) as Parameters<typeof attachmentWorkflow.subtasks.update>[0]
    )
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result.ok ? syncTaskMarkdown(result, result.data.taskId) : result
  })
  ipcMain.handle('subtasks:set-completed', async (_event, input) => {
    const result = attachmentWorkflow.subtasks.setCompleted(
      (input ?? {}) as { id: string; completed: boolean }
    )
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result.ok ? syncTaskMarkdown(result, result.data.taskId) : result
  })
  ipcMain.handle('subtasks:delete', async (_event, input) => {
    const subtaskId = input?.id
    const parent =
      typeof subtaskId === 'string'
        ? (database
            .prepare('SELECT task_id FROM attachment_subtasks WHERE id = ?')
            .get(subtaskId) as { task_id: string } | undefined)
        : undefined
    const result = attachmentWorkflow.subtasks.delete((input ?? {}) as { id: string })
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result.ok && parent ? syncTaskMarkdown(result, parent.task_id) : result
  })
  ipcMain.handle('files:choose-root-directory', async () => {
    if (!integrations.attachmentFiles) {
      return { ok: false, error: { code: 'INTERNAL', message: '当前无法打开文件夹选择窗口。' } }
    }
    try {
      const selectedPath = await integrations.attachmentFiles.chooseRootDirectory()
      if (selectedPath === null) return settings.get()
      const result = await attachmentStorage.setRootDirectory({ path: selectedPath })
      return result.ok ? settings.get() : result
    } catch {
      return { ok: false, error: { code: 'INTERNAL', message: '无法设置附件资料目录。' } }
    }
  })
  ipcMain.handle('files:choose-and-add-to-task', async (_event, input) => {
    if (!integrations.attachmentFiles) {
      return { ok: false, error: { code: 'INTERNAL', message: '当前无法打开文件选择窗口。' } }
    }
    const taskId = input?.taskId
    if (typeof taskId !== 'string' || !taskId.trim()) {
      return { ok: false, error: { code: 'VALIDATION', message: '请选择一个附件任务。' } }
    }
    try {
      const paths = await integrations.attachmentFiles.chooseFiles()
      if (paths === null) return { ok: true, data: { canceled: true, added: [], failed: [] } }
      const result = await attachmentStorage.addFilesToTask({ taskId, paths })
      if (!result.ok) return result
      const response = { ok: true as const, data: { ...result.data, canceled: false } }
      return result.data.added.length > 0 ? syncTaskMarkdown(response, taskId) : response
    } catch {
      return { ok: false, error: { code: 'INTERNAL', message: '无法添加所选资料。' } }
    }
  })
  ipcMain.handle('files:read-clipboard-files', async () => {
    if (!integrations.clipboard) return { ok: true, data: [] }
    try {
      const files: Array<{ name: string; path: string }> = []
      const seen = new Set<string>()
      for (const item of await integrations.clipboard.read()) {
        const uriListType = item.types.find((type) => type === 'text/uri-list')
        if (!uriListType) continue
        const uriList = await (await item.getType(uriListType)).text()
        for (const line of uriList.split(/\r?\n/)) {
          const value = line.trim()
          if (!value || value.startsWith('#')) continue
          try {
            const url = new URL(value)
            if (url.protocol !== 'file:') continue
            const path = fileURLToPath(url)
            if (seen.has(path)) continue
            seen.add(path)
            files.push({ name: basename(path), path })
          } catch {
            continue
          }
        }
      }
      return { ok: true, data: files }
    } catch {
      return { ok: false, error: { code: 'INTERNAL', message: '无法读取剪贴板中的文件。' } }
    }
  })
  ipcMain.handle('files:add-to-task', async (_event, input) => {
    const taskId = input?.taskId
    const paths = input?.paths
    if (
      typeof taskId !== 'string' ||
      !taskId.trim() ||
      !Array.isArray(paths) ||
      paths.length === 0 ||
      paths.some((path: unknown) => typeof path !== 'string' || !path.trim())
    ) {
      return { ok: false, error: { code: 'VALIDATION', message: '请选择要添加的本机文件。' } }
    }
    try {
      const result = await attachmentStorage.addFilesToTask({ taskId, paths })
      if (!result.ok) return result
      const response = { ok: true as const, data: { ...result.data, canceled: false } }
      return result.data.added.length > 0 ? syncTaskMarkdown(response, taskId) : response
    } catch {
      return { ok: false, error: { code: 'INTERNAL', message: '无法添加所选资料。' } }
    }
  })
  ipcMain.handle('files:list', (_event, input) =>
    attachmentStorage.list((input ?? {}) as { taskId: string })
  )
  ipcMain.handle('files:open', async (_event, input) => {
    if (!integrations.attachmentFiles) {
      return { ok: false, error: { code: 'INTERNAL', message: '当前无法打开系统文件。' } }
    }
    const attachment = await attachmentStorage.get((input ?? {}) as { id: string })
    if (!attachment.ok) return attachment
    try {
      const error = await integrations.attachmentFiles.openPath(attachment.data.absolutePath)
      return error
        ? { ok: false, error: { code: 'INTERNAL', message: `无法打开资料：${error}` } }
        : { ok: true, data: undefined }
    } catch {
      return { ok: false, error: { code: 'INTERNAL', message: '无法打开系统文件。' } }
    }
  })
  ipcMain.handle('files:show-in-folder', async (_event, input) => {
    if (!integrations.attachmentFiles) {
      return { ok: false, error: { code: 'INTERNAL', message: '当前无法打开资料所在文件夹。' } }
    }
    const attachment = await attachmentStorage.get((input ?? {}) as { id: string })
    if (!attachment.ok) return attachment
    try {
      integrations.attachmentFiles.showItemInFolder(attachment.data.absolutePath)
      return { ok: true, data: undefined }
    } catch {
      return { ok: false, error: { code: 'INTERNAL', message: '无法打开资料所在文件夹。' } }
    }
  })
  ipcMain.handle('files:remove', async (_event, input) => {
    const removed = await attachmentStorage.remove((input ?? {}) as { id: string })
    if (!removed.ok) return removed
    const generated = await taskMarkdown.write({ taskId: removed.data.taskId })
    if (!generated.ok) {
      console.error(
        `资料索引已删除，但附件任务 ${removed.data.taskId} 的任务说明文件更新失败：${generated.error.message}`
      )
    }
    return { ok: true, data: undefined }
  })
  ipcMain.handle('files:preview-image', (_event, input) =>
    attachmentStorage.previewImage((input ?? {}) as { id: string })
  )
  ipcMain.handle('task-links:list', (_event, input) =>
    taskLinks.list((input ?? {}) as { taskId: string })
  )
  ipcMain.handle('task-links:create', async (_event, input) => {
    const created = taskLinks.create((input ?? {}) as Parameters<typeof taskLinks.create>[0])
    return created.ok ? syncTaskMarkdown(created, created.data.taskId) : created
  })
  ipcMain.handle('task-links:update', async (_event, input) => {
    const updated = taskLinks.update((input ?? {}) as Parameters<typeof taskLinks.update>[0])
    return updated.ok ? syncTaskMarkdown(updated, updated.data.taskId) : updated
  })
  ipcMain.handle('task-links:remove', async (_event, input) => {
    const request = (input ?? {}) as { id: string }
    const link = taskLinks.get(request)
    if (!link.ok) return link
    const removed = taskLinks.remove(request)
    return removed.ok ? syncTaskMarkdown(removed, link.data.taskId) : removed
  })
  ipcMain.handle('task-links:open', async (_event, input) => {
    if (!integrations.openExternal) {
      return { ok: false, error: { code: 'INTERNAL', message: '当前无法打开网络链接。' } }
    }
    const link = taskLinks.get((input ?? {}) as { id: string })
    if (!link.ok) return link
    let parsed: URL
    try {
      parsed = new URL(link.data.url)
    } catch {
      return { ok: false, error: { code: 'VALIDATION', message: '链接地址无效，无法打开。' } }
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) {
      return {
        ok: false,
        error: { code: 'VALIDATION', message: '仅支持打开 HTTP 或 HTTPS 链接。' }
      }
    }
    try {
      await integrations.openExternal(link.data.url)
      return { ok: true, data: undefined }
    } catch {
      return { ok: false, error: { code: 'INTERNAL', message: '无法打开网络链接。' } }
    }
  })
  ipcMain.handle('files:open-task-folder', async (_event, input) => {
    if (!integrations.attachmentFiles) {
      return { ok: false, error: { code: 'INTERNAL', message: '当前无法打开任务文件夹。' } }
    }
    const task = attachmentWorkflow.get({ id: input?.taskId })
    if (!task.ok) return task
    try {
      integrations.attachmentFiles.showItemInFolder(task.data.folderPath)
      return { ok: true, data: undefined }
    } catch {
      return { ok: false, error: { code: 'INTERNAL', message: '无法打开任务文件夹。' } }
    }
  })
  ipcMain.handle('archives:temporary:list', (_event, input) =>
    archives.listTemporary(input as { groupId?: string } | undefined)
  )
  ipcMain.handle('archives:temporary:restore', (_event, input) => {
    const result = archives.restoreTemporary((input ?? {}) as { id: string })
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result
  })
  ipcMain.handle('reminders:notifications:list', () => reminders.listNotifications())
  ipcMain.handle('reminders:notifications:unread-count', () => reminders.getUnreadCount())
  ipcMain.handle('reminders:notifications:mark-read', (_event, input) => {
    return reminders.markNotificationRead((input ?? {}) as { id: string })
  })
  ipcMain.handle('reminders:notifications:dismiss', (_event, input) => {
    return reminders.dismissNotification((input ?? {}) as { id: string })
  })
  ipcMain.handle('settings:get', () => {
    const result = settings.get()
    if (result.ok && integrations.launchAtLogin) {
      return { ok: true, data: { ...result.data, launchAtLogin: integrations.launchAtLogin.get() } }
    }
    return result
  })
  ipcMain.handle('settings:launch-at-login:set', (_event, input) => {
    if (typeof input?.enabled !== 'boolean') {
      return { ok: false, error: { code: 'VALIDATION', message: '请选择是否在登录时启动。' } }
    }
    try {
      const applied = integrations.launchAtLogin?.set(input.enabled)
      if (integrations.launchAtLogin && applied !== input.enabled) {
        const message =
          integrations.platform === 'win32'
            ? 'Windows 未确认登录启动设置，请检查系统设置中的启动应用。'
            : integrations.platform === 'darwin'
              ? 'macOS 未确认开机启动设置，请检查系统设置中的登录项。'
              : '系统未确认登录启动设置，请检查系统的启动应用设置。'
        return {
          ok: false,
          error: {
            code: 'INTERNAL',
            message
          }
        }
      }
      return settings.setLaunchAtLogin(input)
    } catch {
      return { ok: false, error: { code: 'INTERNAL', message: '无法更新登录启动设置。' } }
    }
  })
  ipcMain.handle('settings:last-selected-group:set', (_event, input) =>
    settings.setLastSelectedGroup((input ?? {}) as { groupId: string | null })
  )
  ipcMain.handle('settings:theme:set', (_event, input) =>
    settings.setTheme((input ?? {}) as Parameters<typeof settings.setTheme>[0])
  )
}
