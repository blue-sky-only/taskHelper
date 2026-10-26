import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'

function createWindow(): void {
  // 创建应用主窗口。
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // 开发时加载 Vite 地址，生产时加载打包后的页面。
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Electron 初始化完成后创建应用窗口。
app.whenReady().then(() => {
  // 设置 Windows 通知使用的应用标识。
  electronApp.setAppUserModelId('com.taskhelper.app')

  // 开发环境允许 F12 打开开发者工具；生产环境忽略刷新快捷键。
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // 脚手架 IPC 连通性占位，业务接口将在后续阶段替换。
  ipcMain.on('ping', () => console.log('pong'))

  createWindow()

  app.on('activate', function () {
    // 用户点击 Dock 图标且没有窗口时重新创建主窗口。
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// macOS 关闭所有窗口后仍保持应用运行，用户可通过 Dock 重新打开。
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
