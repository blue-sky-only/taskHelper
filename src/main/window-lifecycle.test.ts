import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import {
  registerWindowLifecycle,
  type LifecycleApp,
  type LifecycleTray,
  type LifecycleWindow,
  type TrayMenuAction
} from './window-lifecycle'

function makeLifecycle(platform: NodeJS.Platform = 'win32'): {
  windowEvents: EventEmitter
  appEvents: EventEmitter
  trayEvents: EventEmitter
  window: LifecycleWindow & { hide: ReturnType<typeof vi.fn>; show: ReturnType<typeof vi.fn>; focus: ReturnType<typeof vi.fn> }
  tray: LifecycleTray & { setToolTip: ReturnType<typeof vi.fn> }
  app: LifecycleApp & { quit: ReturnType<typeof vi.fn> }
  createTray: () => LifecycleTray
  setTrayMenu: (tray: LifecycleTray, actions: TrayMenuAction[]) => void
  menuActions: () => TrayMenuAction[]
} {
  const windowEvents = new EventEmitter()
  const appEvents = new EventEmitter()
  const window = {
    on: windowEvents.on.bind(windowEvents),
    hide: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    isDestroyed: vi.fn(() => false)
  }
  const trayEvents = new EventEmitter()
  const tray = {
    setToolTip: vi.fn(),
    on: trayEvents.on.bind(trayEvents)
  }
  const app = {
    on: appEvents.on.bind(appEvents),
    quit: vi.fn()
  }
  let menuActions: Array<{ label: string; click: () => void }> = []
  const createTray = vi.fn(() => tray)
  const setTrayMenu = vi.fn((_tray, actions) => {
    menuActions = actions
  })

  registerWindowLifecycle({ platform, window, app, createTray, setTrayMenu })

  return { windowEvents, appEvents, trayEvents, window, tray, app, createTray, setTrayMenu, menuActions: () => menuActions }
}

describe('桌面窗口生命周期', () => {
  it('Windows 关闭主窗口时隐藏到托盘，双击托盘可重新打开窗口', () => {
    const lifecycle = makeLifecycle()
    const closeEvent = { preventDefault: vi.fn() }

    lifecycle.windowEvents.emit('close', closeEvent)
    lifecycle.trayEvents.emit('double-click')

    expect(closeEvent.preventDefault).toHaveBeenCalledOnce()
    expect(lifecycle.window.hide).toHaveBeenCalledOnce()
    expect(lifecycle.createTray).toHaveBeenCalledOnce()
    expect(lifecycle.tray.setToolTip).toHaveBeenCalledWith('TaskHelper')
    expect(lifecycle.window.show).toHaveBeenCalledOnce()
    expect(lifecycle.window.focus).toHaveBeenCalledOnce()
  })

  it('Windows 托盘菜单提供退出，退出应用时允许窗口正常关闭', () => {
    const lifecycle = makeLifecycle()
    const firstClose = { preventDefault: vi.fn() }
    lifecycle.windowEvents.emit('close', firstClose)

    expect(lifecycle.menuActions().map(({ label }) => label)).toEqual(['打开 TaskHelper', '退出 TaskHelper'])
    lifecycle.menuActions()[1].click()
    expect(lifecycle.app.quit).toHaveBeenCalledOnce()

    lifecycle.appEvents.emit('before-quit')
    const quitClose = { preventDefault: vi.fn() }
    lifecycle.windowEvents.emit('close', quitClose)

    expect(quitClose.preventDefault).not.toHaveBeenCalled()
  })

  it('macOS 关闭窗口时不创建托盘，也不阻止系统关闭事件', () => {
    const lifecycle = makeLifecycle('darwin')
    const closeEvent = { preventDefault: vi.fn() }

    lifecycle.windowEvents.emit('close', closeEvent)

    expect(closeEvent.preventDefault).not.toHaveBeenCalled()
    expect(lifecycle.window.hide).not.toHaveBeenCalled()
    expect(lifecycle.createTray).not.toHaveBeenCalled()
  })
})
