'use strict';

const { app, BrowserWindow, Menu, clipboard, ipcMain, nativeTheme, screen, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const PREFS_FILE = 'preferences.json';
const isDev = !app.isPackaged;

let mainWindow = null;
let preferences = { theme: 'light', windowBounds: null };
let boundsTimer = null;

const prefsPath = () => path.join(app.getPath('userData'), PREFS_FILE);

function loadPreferences() {
  try {
    const raw = fs.readFileSync(prefsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    preferences = {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      windowBounds:
        parsed.windowBounds && Number.isFinite(parsed.windowBounds.width) && Number.isFinite(parsed.windowBounds.height)
          ? parsed.windowBounds
          : null,
    };
  } catch {
    // First run, or a corrupt preferences file: keep the defaults.
  }
}

function savePreferences() {
  try {
    fs.mkdirSync(path.dirname(prefsPath()), { recursive: true });
    fs.writeFileSync(prefsPath(), JSON.stringify(preferences, null, 2), 'utf8');
  } catch {
    // Preferences are a convenience; failing to save them must not break the app.
  }
}

function isVisibleOnSomeDisplay(bounds) {
  return screen.getAllDisplays().some(({ workArea }) => {
    const overlapX = Math.max(0, Math.min(bounds.x + bounds.width, workArea.x + workArea.width) - Math.max(bounds.x, workArea.x));
    const overlapY = Math.max(0, Math.min(bounds.y + bounds.height, workArea.y + workArea.height) - Math.max(bounds.y, workArea.y));
    return overlapX >= 80 && overlapY >= 80;
  });
}

function restoreBounds() {
  const saved = preferences.windowBounds;
  if (!saved || !isVisibleOnSomeDisplay(saved)) return null;
  return {
    x: Math.round(saved.x),
    y: Math.round(saved.y),
    width: Math.max(980, Math.round(saved.width)),
    height: Math.max(640, Math.round(saved.height)),
  };
}

function rememberBounds() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized()) return;
  if (boundsTimer) clearTimeout(boundsTimer);
  boundsTimer = setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMaximized() || mainWindow.isFullScreen()) return;
    const b = mainWindow.getBounds();
    preferences.windowBounds = { x: b.x, y: b.y, width: b.width, height: b.height };
    savePreferences();
  }, 350);
}

function createWindow() {
  const bounds = restoreBounds();
  nativeTheme.themeSource = preferences.theme;

  mainWindow = new BrowserWindow({
    width: bounds?.width ?? 1300,
    height: bounds?.height ?? 860,
    x: bounds?.x,
    y: bounds?.y,
    minWidth: 980,
    minHeight: 640,
    show: false,
    title: 'EmojiCraft',
    backgroundColor: preferences.theme === 'dark' ? '#08131d' : '#eef2f6',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'renderer', 'assets', 'logo.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: isDev,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (!process.env.EMOJICRAFT_SMOKE) mainWindow.focus();
  });

  mainWindow.on('resize', rememberBounds);
  mainWindow.on('move', rememberBounds);
  mainWindow.on('close', () => {
    if (boundsTimer) clearTimeout(boundsTimer);
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMaximized() && !mainWindow.isFullScreen()) {
      const b = mainWindow.getBounds();
      preferences.windowBounds = { x: b.x, y: b.y, width: b.width, height: b.height };
    }
    savePreferences();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  mainWindow.webContents.session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));

  if (process.env.EMOJICRAFT_SMOKE) {
    mainWindow.webContents.once('did-finish-load', () => {
      // Development-only visual smoke test; never bundled into the packaged app.
      const { runSmoke } = require(path.join(__dirname, '..', '..', 'scripts', 'smoke-runner.js'));
      runSmoke(mainWindow)
        .catch((error) => console.error('[smoke] failed:', error))
        .finally(() => app.quit());
    });
  }
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(isDev ? [{ type: 'separator' }, { role: 'toggleDevTools' }] : []),
      ],
    },
    ...(isMac ? [{ role: 'windowMenu' }] : []),
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.sonuslucis.emojicraft');
    loadPreferences();
    buildMenu();

    ipcMain.handle('clipboard:write', async (_event, text) => {
      if (typeof text !== 'string' || text.length === 0 || text.length > 10000) return false;
      await clipboard.writeText(text);
      return true;
    });

    ipcMain.handle('prefs:set-theme', (_event, theme) => {
      if (theme !== 'light' && theme !== 'dark') return false;
      preferences.theme = theme;
      nativeTheme.themeSource = theme;
      savePreferences();
      return true;
    });

    ipcMain.handle('prefs:get', () => ({ theme: preferences.theme }));

    ipcMain.handle('app:info', () => ({
      version: app.getVersion(),
      platform: process.platform,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
    }));

    ipcMain.handle('app:open-external', async (_event, url) => {
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:') return false;
        if (parsed.hostname !== 'sonuslucis.com' && parsed.hostname !== 'www.sonuslucis.com') return false;
        await shell.openExternal(parsed.toString());
        return true;
      } catch {
        return false;
      }
    });

    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
