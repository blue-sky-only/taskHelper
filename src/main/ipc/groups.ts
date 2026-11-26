import type { IpcMain } from 'electron'
import type { GroupService } from '../groups'

export function registerGroupIpcHandlers(
  ipcMain: Pick<IpcMain, 'handle'>,
  groups: GroupService
): void {
  ipcMain.handle('groups:list', () => groups.list())
  ipcMain.handle('groups:list-with-counts', () => groups.listWithCounts())
  ipcMain.handle('groups:reorder', (_event, input) =>
    groups.reorder((input ?? {}) as { orderedIds: string[] })
  )
  ipcMain.handle('groups:create', (_event, input) =>
    groups.create((input ?? {}) as { name: string })
  )
  ipcMain.handle('groups:rename', (_event, input) =>
    groups.rename((input ?? {}) as { id: string; name: string })
  )
  ipcMain.handle('groups:delete', (_event, input) => groups.delete((input ?? {}) as { id: string }))
}
