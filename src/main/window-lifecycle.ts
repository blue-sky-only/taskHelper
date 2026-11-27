import { APP_NAME } from '../shared/app-name'

export interface WindowCloseEvent {
  preventDefault(): void
}

export interface LifecycleWindow {
  on(event: 'close', listener: (event: WindowCloseEvent) => void): unknown
  hide(): void
  show(): void
  focus(): void
  isDestroyed(): boolean
}

export interface LifecycleApp {
  on(event: 'before-quit', listener: () => void): unknown
  quit(): void
}

export interface LifecycleTray {
  setToolTip(text: string): void
  on(event: 'double-click', listener: () => void): unknown
}

export interface TrayMenuAction {
  label: string
  click(): void
}

export function registerWindowLifecycle(options: {
  platform: NodeJS.Platform
  window: LifecycleWindow
  app: LifecycleApp
  createTray: () => LifecycleTray
  setTrayMenu: (tray: LifecycleTray, actions: TrayMenuAction[]) => void
}): void {
  if (options.platform !== 'win32') return

  let isQuitting = false
  let tray: LifecycleTray | undefined
  options.app.on('before-quit', () => {
    isQuitting = true
  })

  const openWindow = (): void => {
    if (options.window.isDestroyed()) return
    options.window.show()
    options.window.focus()
  }

  options.window.on('close', (event) => {
    if (isQuitting) return
    event.preventDefault()
    options.window.hide()

    if (tray) return
    tray = options.createTray()
    tray.setToolTip(APP_NAME)
    tray.on('double-click', openWindow)
    options.setTrayMenu(tray, [
      { label: `打开 ${APP_NAME}`, click: openWindow },
      { label: `退出 ${APP_NAME}`, click: () => options.app.quit() }
    ])
  })
}
