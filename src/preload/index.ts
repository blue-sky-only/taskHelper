import { contextBridge } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

// 向渲染进程暴露的业务接口。
const api = {}

// 开启上下文隔离时使用 contextBridge 暴露接口。
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // 未开启上下文隔离时使用全局对象兼容脚手架运行方式。
  // @ts-ignore 类型声明在 index.d.ts 中定义。
  window.electron = electronAPI
  // @ts-ignore 类型声明在 index.d.ts 中定义。
  window.api = api
}
