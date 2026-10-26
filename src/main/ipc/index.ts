import type { IpcMain } from 'electron'
import type Database from 'better-sqlite3'
import { createArchiveService } from '../archives'
import { createAttachmentWorkflow } from '../attachment-workflow'
import { createGroupService } from '../groups'
import { createReminderService, type ReminderScheduler } from '../reminders'
import { createSettingsService } from '../settings'
import { createTemporaryItemService } from '../temporary-items'
import { registerGroupIpcHandlers } from './groups'

type IpcRegistry = Pick<IpcMain, 'handle'>

export interface IpcIntegrations {
  reminderScheduler?: ReminderScheduler
  launchAtLogin?: { get(): boolean; set(enabled: boolean): boolean }
}

export function registerTaskHelperIpcHandlers(
  ipcMain: IpcRegistry,
  database: Database.Database,
  integrations: IpcIntegrations = {}
): void {
  registerGroupIpcHandlers(ipcMain, createGroupService(database))
  const items = createTemporaryItemService(database)
  const archives = createArchiveService(database)
  const reminders = createReminderService(database)
  const settings = createSettingsService(database)
  const attachmentWorkflow = createAttachmentWorkflow(database)

  ipcMain.handle('temporary-items:list', (_event, input) =>
    items.list((input ?? {}) as { groupId: string })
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
  ipcMain.handle('attachment-tasks:get', (_event, input) =>
    attachmentWorkflow.get((input ?? {}) as { id: string })
  )
  ipcMain.handle('attachment-tasks:create', (_event, input) =>
    attachmentWorkflow.create((input ?? {}) as Parameters<typeof attachmentWorkflow.create>[0])
  )
  ipcMain.handle('attachment-tasks:update', (_event, input) =>
    attachmentWorkflow.update((input ?? {}) as Parameters<typeof attachmentWorkflow.update>[0])
  )
  ipcMain.handle('attachment-tasks:set-completed', (_event, input) =>
    attachmentWorkflow.setCompleted((input ?? {}) as { id: string; completed: boolean })
  )
  ipcMain.handle('attachment-tasks:archive', (_event, input) =>
    attachmentWorkflow.archive((input ?? {}) as { id: string })
  )
  ipcMain.handle('attachment-tasks:restore', (_event, input) =>
    attachmentWorkflow.restore((input ?? {}) as { id: string })
  )
  ipcMain.handle('subtasks:list', (_event, input) =>
    attachmentWorkflow.subtasks.list((input ?? {}) as { taskId: string })
  )
  ipcMain.handle('subtasks:create', (_event, input) =>
    attachmentWorkflow.subtasks.create(
      (input ?? {}) as Parameters<typeof attachmentWorkflow.subtasks.create>[0]
    )
  )
  ipcMain.handle('subtasks:update', (_event, input) =>
    attachmentWorkflow.subtasks.update(
      (input ?? {}) as Parameters<typeof attachmentWorkflow.subtasks.update>[0]
    )
  )
  ipcMain.handle('subtasks:set-completed', (_event, input) =>
    attachmentWorkflow.subtasks.setCompleted((input ?? {}) as { id: string; completed: boolean })
  )
  ipcMain.handle('subtasks:delete', (_event, input) =>
    attachmentWorkflow.subtasks.delete((input ?? {}) as { id: string })
  )
  ipcMain.handle('archives:temporary:list', (_event, input) =>
    archives.listTemporary(input as { groupId?: string } | undefined)
  )
  ipcMain.handle('archives:temporary:restore', (_event, input) => {
    const result = archives.restoreTemporary((input ?? {}) as { id: string })
    if (result.ok) integrations.reminderScheduler?.refresh()
    return result
  })
  ipcMain.handle('reminders:notifications:list', () => reminders.listNotifications())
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
        return {
          ok: false,
          error: {
            code: 'INTERNAL',
            message: 'macOS 未确认开机启动设置，请检查系统设置中的登录项。'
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
  ipcMain.handle('settings:attachment-root:set', (_event, input) =>
    settings.setAttachmentRootDirectory((input ?? {}) as { path: string | null })
  )
}
