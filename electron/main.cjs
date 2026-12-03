const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let mainWindow = null;
let audienceWindow = null;
let serverHandle = null;
let isQuitting = false;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

if (process.platform === 'win32') {
  app.setAppUserModelId('com.dnt.karate.datasport');
}

function getAppRoot() {
  return app.getAppPath();
}

function getDesktopIconPath() {
  const candidates = [
    path.join(__dirname, 'icon.png'),
    path.join(getAppRoot(), 'public', 'app-icon.png'),
    path.join(getAppRoot(), 'dist', 'app-icon.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function getLocalBaseUrl() {
  const port = serverHandle?.port || 3000;
  return `http://127.0.0.1:${port}`;
}

function getDesktopServerInfo() {
  const port = serverHandle?.port || 3000;
  const ip = serverHandle?.ip || '127.0.0.1';
  const dataDir =
    serverHandle?.dataDir || path.join(app.getPath('userData'), 'tournament-data');
  return {
    isDesktopApp: true,
    platform: process.platform,
    port,
    ip,
    url: `http://${ip}:${port}`,
    dataDir,
  };
}

function openAudienceWindow() {
  if (audienceWindow && !audienceWindow.isDestroyed()) {
    if (audienceWindow.isMinimized()) audienceWindow.restore();
    audienceWindow.focus();
    return audienceWindow;
  }

  audienceWindow = new BrowserWindow({
    width: 1280,
    height: 768,
    minWidth: 960,
    minHeight: 600,
    title: 'Màn Hình Khán Giả - DNT Karate Datasport',
    icon: getDesktopIconPath(),
    autoHideMenuBar: true,
    backgroundColor: '#000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  audienceWindow.setMenuBarVisibility(false);
  audienceWindow.once('ready-to-show', () => {
    if (audienceWindow && !audienceWindow.isDestroyed()) {
      audienceWindow.maximize();
      audienceWindow.show();
    }
  });
  audienceWindow.on('closed', () => {
    audienceWindow = null;
  });

  audienceWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      if (!url.startsWith(getLocalBaseUrl())) {
        void shell.openExternal(url);
      }
    }
    return { action: 'deny' };
  });

  void audienceWindow.loadURL(`${getLocalBaseUrl()}/#audience`);
  return audienceWindow;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'DNT Karate Datasport',
    icon: getDesktopIconPath(),
    autoHideMenuBar: true,
    backgroundColor: '#f8fafc',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.maximize();
      mainWindow.show();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.includes('#audience')) {
      openAudienceWindow();
      return { action: 'deny' };
    }
    if (url.startsWith(getLocalBaseUrl())) {
      return { action: 'allow' };
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (audienceWindow && !audienceWindow.isDestroyed()) {
      audienceWindow.close();
    }
  });

  void mainWindow.loadURL(getLocalBaseUrl());
}

async function startEmbeddedBackend() {
  process.env.DNT_EMBEDDED_SERVER = '1';

  const appRoot = getAppRoot();
  const dataDir = path.join(app.getPath('userData'), 'tournament-data');
  const distDir = path.join(appRoot, 'dist');
  const serverEntry = path.join(appRoot, 'dist-server', 'server.mjs');

  if (!fs.existsSync(serverEntry)) {
    throw new Error(
      `Không tìm thấy file máy chủ nhúng (${serverEntry}). Vui lòng chạy "npm run build" trước khi mở Desktop App.`
    );
  }

  const serverModule = await import(pathToFileURL(serverEntry).href);
  if (typeof serverModule.startServer !== 'function') {
    throw new Error('Module máy chủ không hợp lệ (thiếu startServer).');
  }

  serverHandle = await serverModule.startServer({
    port: 3000,
    allowPortFallback: true,
    dataDir,
    distDir,
    appRoot,
    forceProductionStatic: true,
  });
}

function registerIpcHandlers() {
  ipcMain.handle('dnt:get-server-info', () => getDesktopServerInfo());

  ipcMain.handle('dnt:open-audience-window', () => {
    openAudienceWindow();
    return true;
  });

  ipcMain.handle('dnt:open-data-folder', async () => {
    const info = getDesktopServerInfo();
    if (!fs.existsSync(info.dataDir)) {
      fs.mkdirSync(info.dataDir, { recursive: true });
    }
    await shell.openPath(info.dataDir);
    return true;
  });

  ipcMain.handle('dnt:toggle-fullscreen', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!win || win.isDestroyed()) return false;
    const next = !win.isFullScreen();
    win.setFullScreen(next);
    return next;
  });
}

async function shutdownBackend() {
  if (!serverHandle) return;
  const handle = serverHandle;
  serverHandle = null;
  try {
    handle.io?.close();
  } catch {
    // Ignore socket close error
  }
  await new Promise((resolve) => {
    try {
      handle.server?.close(() => resolve());
      setTimeout(resolve, 1000);
    } catch {
      resolve();
    }
  });
}

if (gotSingleInstanceLock) {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      Menu.setApplicationMenu(null);
      registerIpcHandlers();
      await startEmbeddedBackend();
      createMainWindow();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      dialog.showErrorBox('Lỗi khởi động DNT Karate Datasport', message);
      app.quit();
    }
  });

  app.on('activate', () => {
    if (!mainWindow && serverHandle) {
      createMainWindow();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', (event) => {
    if (!isQuitting && serverHandle) {
      event.preventDefault();
      isQuitting = true;
      void shutdownBackend().finally(() => {
        app.quit();
      });
    }
  });
}
