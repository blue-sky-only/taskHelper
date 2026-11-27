import {
  app,
  clipboard,
  shell,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Tray
} from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { createAppDatabase } from './database'
import { registerTaskHelperIpcHandlers } from './ipc'
import { createReminderScheduler } from './reminders'
import { createInAppReminderNotifier } from './in-app-reminder-notifier'
import { registerWindowLifecycle } from './window-lifecycle'
import { setDevelopmentDockIcon } from './dock-icon'
import { resolveUserDataPath } from './user-data'
import { APP_NAME } from '../shared/app-name'

// 开发模式下运行的仍是 Electron.app，需主动改写应用名，否则系统菜单栏与托盘显示 "Electron"。
app.setName(APP_NAME)
// Electron 默认按应用名推导数据目录，改名会让既有本机数据留在旧目录，这里固定目录名。
app.setPath('userData', resolveUserDataPath(app.getPath('appData')))

let database: ReturnType<typeof createAppDatabase> | undefined
let reminderScheduler: ReturnType<typeof createReminderScheduler> | undefined
let mainWindow: BrowserWindow | null = null
const notifyInAppReminderList = createInAppReminderNotifier(() => mainWindow)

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

app.whenReady().then(() => {
  try {
    startApplication()
  } catch (error) {
    // 数据库或迁移失败时给出明确提示，避免应用静默启动失败且无从排查。
    dialog.showErrorBox(
      `${APP_NAME}无法启动`,
      `本机数据初始化失败：${describeStartupError(error)}\n请检查本机磁盘空间与文件权限后重试。`
    )
    app.quit()
  }
})

function describeStartupError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.includes('UNIQUE constraint failed')
    ? '本机数据中存在重复记录，无法完成数据升级。'
    : message
}

function startApplication(): void {
  setDevelopmentDockIcon(process.platform, is.dev, app.dock, nativeImage.createFromPath(icon))
  if (is.dev) {
    void import('electron-debug').then(({ default: electronDebug }) => electronDebug())
  }
  electronApp.setAppUserModelId('com.taskhelper.app')
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))
  database = createAppDatabase(join(app.getPath('userData'), 'taskhelper.sqlite'))
  reminderScheduler = createReminderScheduler(database, notifyInAppReminderList)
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
    openExternal: (url) => shell.openExternal(url),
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
    createTray: () => new Tray(nativeImage.createFromPath(icon).resize({ width: 16, height: 16 })),
    setTrayMenu: (tray, actions) => {
      const menu = Menu.buildFromTemplate(actions.map(({ label, click }) => ({ label, click })))
      const nativeTray = tray as Tray
      nativeTray.setContextMenu(menu)
    }
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}

app.on('will-quit', () => {
  reminderScheduler?.stop()
  reminderScheduler = undefined
  database?.close()
  database = undefined
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
