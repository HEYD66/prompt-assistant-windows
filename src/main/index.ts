import { app, BrowserWindow, Menu, net, protocol, shell } from 'electron'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { LibraryDatabase } from './database'
import { MediaService } from './media-service'
import { BackupService } from './backup-service'
import { prepareDataPaths, resolveDataPaths } from './paths'
import { registerIpcHandlers } from './ipc'

const currentDirectory = dirname(fileURLToPath(import.meta.url))
const dataPaths = resolveDataPaths()
prepareDataPaths(dataPaths)

// These paths must be changed before Electron creates its default browser session.
app.setPath('userData', dataPaths.userData)
app.setPath('sessionData', dataPaths.sessionData)

protocol.registerSchemesAsPrivileged([{
  scheme: 'media',
  privileges: {
    standard: true,
    secure: true,
    corsEnabled: true,
    supportFetchAPI: true,
    stream: true
  }
}])

const hasSingleInstanceLock = app.requestSingleInstanceLock()
let mainWindow: BrowserWindow | null = null
let database: LibraryDatabase | null = null

function isSafeExternalUrl(value: string): boolean {
  try {
    const protocolName = new URL(value).protocol
    return protocolName === 'http:' || protocolName === 'https:'
  } catch {
    return false
  }
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1000,
    height: 680,
    minWidth: 1000,
    minHeight: 680,
    show: false,
    backgroundColor: '#111318',
    title: '提示词小助手',
    frame: false,
    webPreferences: {
      preload: join(currentDirectory, '../preload/index.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true
    }
  })

  window.once('ready-to-show', () => window.show())
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    const currentUrl = window.webContents.getURL()
    if (url !== currentUrl) event.preventDefault()
  })

  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  if (rendererUrl) void window.loadURL(rendererUrl)
  else void window.loadFile(join(currentDirectory, '../renderer/index.html'))
  return window
}

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    database = new LibraryDatabase(dataPaths, app.getVersion())
    const media = new MediaService(database, dataPaths)
    const backups = new BackupService(database, dataPaths)
    registerIpcHandlers(database, media, backups, dataPaths)

    protocol.handle('media', async (request) => {
      try {
        const url = new URL(request.url)
        const thumbnail = url.hostname === 'thumbnail'
        if (!thumbnail && url.hostname !== 'asset') return new Response('Not found', { status: 404 })
        const id = decodeURIComponent(url.pathname.slice(1))
        if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 })
        const resolved = media.resolveAssetPath(id, thumbnail)
        if (!resolved || !existsSync(resolved.path)) return new Response('Not found', { status: 404 })
        const range = request.headers.get('range')
        const fileResponse = await net.fetch(pathToFileURL(resolved.path).toString(), range
          ? { headers: { range } }
          : undefined)
        const headers = new Headers(fileResponse.headers)
        headers.set('Content-Type', resolved.mimeType)
        headers.set('Access-Control-Allow-Origin', '*')
        headers.set('Accept-Ranges', 'bytes')
        return new Response(fileResponse.body, {
          status: fileResponse.status,
          statusText: fileResponse.statusText,
          headers
        })
      } catch {
        return new Response('Not found', {
          status: 404,
          headers: { 'Access-Control-Allow-Origin': '*' }
        })
      }
    })

    mainWindow = createWindow()
    mainWindow.on('closed', () => {
      mainWindow = null
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow()
    })
  }).catch((error) => {
    console.error('应用启动失败', error)
    app.quit()
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  database?.close()
  database = null
})
