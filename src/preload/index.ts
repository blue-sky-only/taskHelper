import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { createTaskHelperApi } from '../shared/api'

const taskHelper = createTaskHelperApi(
  (channel, ...args) => ipcRenderer.invoke(channel, ...args),
  (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on('reminders:notifications-changed', handler)
    return () => ipcRenderer.removeListener('reminders:notifications-changed', handler)
  },
  (file) => webUtils.getPathForFile(file)
)

contextBridge.exposeInMainWorld('taskHelper', taskHelper)
