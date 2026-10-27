import {
  app,
  clipboard,
  shell,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  Tray
} from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { createAppDatabase } from './database'
import { registerTaskHelperIpcHandlers } from './ipc'
import { createReminderScheduler } from './reminders'
import { createReminderTargetDispatcher, registerReminderWindowCleanup } from './reminder-targets'
import { registerWindowLifecycle } from './window-lifecycle'

let database: ReturnType<typeof createAppDatabase> | undefined
let reminderScheduler: ReturnType<typeof createReminderScheduler> | undefined
let mainWindow: BrowserWindow | null = null
const reminderTargets = createReminderTargetDispatcher((windowId, target) => {
  const window = BrowserWindow.fromId(windowId)
  if (window && !window.isDestroyed()) window.webContents.send('reminders:open-item', target)
})

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1040,
    height: 720,
    minWidth: 760,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true
    }
  })
  mainWindow = window
  registerReminderWindowCleanup(window, (windowId) => reminderTargets.forget(windowId))
  window.on('ready-to-show', () => window.show())
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })
  window.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    window.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return window
}

function openReminderTarget(target: {
  groupId: string
  itemId: string
  targetType?: 'temporaryItem' | 'attachmentTask' | 'subtask'
  parentTaskId?: string | null
}): void {
  const window = mainWindow && !mainWindow.isDestroyed() ? mainWindow : createWindow()
  window.show()
  window.focus()
  reminderTargets.enqueue(window.webContents.id, target)
}

app.whenReady().then(() => {
  if (is.dev) {
    void import('electron-debug').then(({ default: electronDebug }) => electronDebug())
  }
  electronApp.setAppUserModelId('com.taskhelper.app')
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))
  ipcMain.on('reminders:renderer-ready', (event) => reminderTargets.markReady(event.sender.id))
  database = createAppDatabase(join(app.getPath('userData'), 'taskhelper.sqlite'))
  reminderScheduler = createReminderScheduler(database, (notice) => {
    try {
      if (Notification.isSupported()) {
        const notification = new Notification({
          title: notice.itemTitle,
          body: `${notice.groupName} · 截止 ${new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(notice.triggeredAt))}`
        })
        notification.on('failed', (_event, reason) => console.error('系统通知发送失败：', reason))
        notification.on('click', () =>
          openReminderTarget({
            groupId: notice.groupId,
            itemId: notice.itemId,
            targetType: notice.targetType,
            parentTaskId: notice.parentTaskId
          })
        )
        notification.show()
      }
    } finally {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('reminders:notifications-changed')
      }
    }
  })
  registerTaskHelperIpcHandlers(ipcMain, database, {
    platform: process.platform,
    reminderScheduler,
    attachmentFiles: {
      chooseRootDirectory: async () => {
        const options: Electron.OpenDialogOptions = {
          properties: ['openDirectory', 'createDirectory']
        }
        const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
        const result = parent
          ? await dialog.showOpenDialog(parent, options)
          : await dialog.showOpenDialog(options)
        return result.canceled ? null : (result.filePaths[0] ?? null)
      },
      chooseFiles: async () => {
        const options: Electron.OpenDialogOptions = { properties: ['openFile', 'multiSelections'] }
        const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
        const result = parent
          ? await dialog.showOpenDialog(parent, options)
          : await dialog.showOpenDialog(options)
        return result.canceled ? null : result.filePaths
      },
      openPath: (path) => shell.openPath(path),
      showItemInFolder: (path) => shell.showItemInFolder(path)
    },
    clipboard,
    launchAtLogin: {
      get: () => app.getLoginItemSettings().openAtLogin,
      set: (enabled) => {
        app.setLoginItemSettings({ openAtLogin: enabled })
        return app.getLoginItemSettings().openAtLogin
      }
    }
  })
  reminderScheduler.start()
  const window = createWindow()
  registerWindowLifecycle({
    platform: process.platform,
    window,
    app,
    createTray: () =>
      new Tray(nativeImage.createFromPath(icon).resize({ width: 16, height: 16 })),
    setTrayMenu: (tray, actions) => {
      const menu = Menu.buildFromTemplate(actions.map(({ label, click }) => ({ label, click })))
      const nativeTray = tray as Tray
      nativeTray.setContextMenu(menu)
    }
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => {
  reminderScheduler?.stop()
  reminderScheduler = undefined
  database?.close()
  database = undefined
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
