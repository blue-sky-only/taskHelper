import type { ReminderOpenTarget } from '../shared/api'

export interface ReminderTargetDispatcher {
  enqueue(windowId: number, target: ReminderOpenTarget): void
  markReady(windowId: number): void
  forget(windowId: number): void
}

export function registerReminderWindowCleanup(
  window: { webContents: { id: number }; on(event: 'closed', listener: () => void): unknown },
  forget: (windowId: number) => void
): void {
  const windowId = window.webContents.id
  window.on('closed', () => forget(windowId))
}

export function createReminderTargetDispatcher(
  send: (windowId: number, target: ReminderOpenTarget) => void
): ReminderTargetDispatcher {
  const readyWindows = new Set<number>()
  const pendingTargets = new Map<number, ReminderOpenTarget>()

  return {
    enqueue(windowId, target) {
      if (readyWindows.has(windowId)) send(windowId, target)
      else pendingTargets.set(windowId, target)
    },
    markReady(windowId) {
      readyWindows.add(windowId)
      const target = pendingTargets.get(windowId)
      if (target) {
        pendingTargets.delete(windowId)
        send(windowId, target)
      }
    },
    forget(windowId) {
      readyWindows.delete(windowId)
      pendingTargets.delete(windowId)
    }
  }
}
