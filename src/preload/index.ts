import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { createTaskHelperApi } from '../shared/api'

const taskHelper = createTaskHelperApi(
  (channel, ...args) => ipcRenderer.invoke(channel, ...args),
  (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      target: { groupId: string; itemId: string }
    ): void => listener(target)
    ipcRenderer.on('reminders:open-item', handler)
    ipcRenderer.send('reminders:renderer-ready')
    return () => ipcRenderer.removeListener('reminders:open-item', handler)
  },
  (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on('reminders:notifications-changed', handler)
    return () => ipcRenderer.removeListener('reminders:notifications-changed', handler)
  },
  (file) => webUtils.getPathForFile(file)
)

contextBridge.exposeInMainWorld('taskHelper', taskHelper)
