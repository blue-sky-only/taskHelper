import { contextBridge, ipcRenderer } from 'electron'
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
  }
)

contextBridge.exposeInMainWorld('taskHelper', taskHelper)
