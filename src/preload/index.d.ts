import type { TaskHelperApi } from '../shared/api'

declare global {
  interface Window {
    taskHelper: TaskHelperApi
  }
}

export {}
