const { app, BrowserWindow, ipcMain, Tray, Menu, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const fsSync = require('fs');
const { autoUpdater } = require('electron-updater');

// Auto Updater Configuration
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;
const dataFilePath = path.join(app.getPath('userData'), 'kanban_data.json');
const settingsFilePath = path.join(app.getPath('userData'), 'settings.json');

// Single Instance Lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
  });
}

// Module-level variables
let mainWindow = null;
let tray = null;
let isQuitting = false;
let closeBehavior = 'exit'; // Default close behavior is exit application
let language = 'en'; // Default language

const THEME_NAMES = ['system', 'dark', 'light'];
const DARK_WINDOW_BACKGROUND = '#191919';
const LIGHT_WINDOW_BACKGROUND = '#f0f0f4';
let theme = 'dark';

function get_window_background() {
  return nativeTheme.shouldUseDarkColors ? DARK_WINDOW_BACKGROUND : LIGHT_WINDOW_BACKGROUND;
}

function apply_theme(new_theme) {
  if (!THEME_NAMES.includes(new_theme)) return;
  theme = new_theme;
  nativeTheme.themeSource = theme;
  if (mainWindow) mainWindow.setBackgroundColor(get_window_background());
}

// Handle Hardware Acceleration BEFORE app is ready
let hwAccelEnabled = true;
try {
  if (fsSync.existsSync(settingsFilePath)) {
    const settings = JSON.parse(fsSync.readFileSync(settingsFilePath, 'utf8'));
    if (settings.hardwareAcceleration === false) {
      hwAccelEnabled = false;
    }
    if (settings.closeBehavior) {
      closeBehavior = settings.closeBehavior;
    }
    if (settings.language) {
      language = settings.language;
    }
    if (THEME_NAMES.includes(settings.theme)) {
      theme = settings.theme;
    }
  }
} catch (e) {
  console.error('Failed to read settings before ready:', e);
}

if (!hwAccelEnabled) {
  app.disableHardwareAcceleration();
}

app.setName('Sydex');
if (process.platform === 'win32') app.setAppUserModelId('com.sydex.app');

function updateTrayMenu() {
  if (!tray) return;
  const showLabel = language === 'tr' ? 'Sydex\'i Göster' : 'Show Sydex';
  const exitLabel = language === 'tr' ? 'Çıkış' : 'Exit';

  const contextMenu = Menu.buildFromTemplate([
    { 
      label: showLabel, 
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      } 
    },
    { type: 'separator' },
    { 
      label: exitLabel, 
      click: () => {
        isQuitting = true;
        app.quit();
      } 
    }
  ]);
  tray.setContextMenu(contextMenu);
}

function createTray() {
  const iconPath = path.join(__dirname, 'app', 'src', 'assets', 'icon.png');
  if (!fsSync.existsSync(iconPath)) {
    console.error('Tray icon not found at', iconPath);
    return;
  }
  tray = new Tray(iconPath);
  tray.setToolTip('Sydex');
  updateTrayMenu();

  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

const createWindow = () => {
  nativeTheme.themeSource = theme;
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    title: 'Sydex',
    icon: path.join(__dirname, 'app', 'src', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    // titleBarStyle: 'hidden', // We can make it look modern
    autoHideMenuBar: true,
    backgroundColor: get_window_background()
  });

  mainWindow.loadFile('app/index.html');

  mainWindow.on('close', (event) => {
    if (!isQuitting && closeBehavior === 'tray') {
      event.preventDefault();
      mainWindow.hide();
    }
  });
};

app.whenReady().then(() => {
  createWindow();
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC Handlers for Data Persistence
ipcMain.handle('load-data', async () => {
  try {
    const data = await fs.readFile(dataFilePath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    if (error.code === 'ENOENT') {
      // File doesn't exist, return default empty state
      return { boards: [], activeBoardId: null };
    }
    console.error('Failed to load data:', error);
    return { boards: [], activeBoardId: null };
  }
});

ipcMain.handle('save-data', async (event, data) => {
  try {
    await fs.writeFile(dataFilePath, JSON.stringify(data, null, 2), 'utf8');
    return { success: true };
  } catch (error) {
    console.error('Failed to save data:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-settings', async () => {
  try {
    const data = await fs.readFile(settingsFilePath, 'utf8');
    const settings = JSON.parse(data);
    settings.runOnStartup = app.getLoginItemSettings().openAtLogin;
    if (settings.closeBehavior === undefined) {
      settings.closeBehavior = 'exit';
    }
    return settings;
  } catch (error) {
    return { 
      hardwareAcceleration: true, 
      runOnStartup: app.getLoginItemSettings().openAtLogin,
      closeBehavior: 'exit'
    }; // Default
  }
});

ipcMain.handle('save-settings', async (event, data) => {
  try {
    if (data.runOnStartup !== undefined) {
      app.setLoginItemSettings({ openAtLogin: data.runOnStartup });
    }
    if (data.closeBehavior !== undefined) {
      closeBehavior = data.closeBehavior;
    }
    if (data.language !== undefined) {
      language = data.language;
      updateTrayMenu();
    }
    if (data.theme !== undefined) apply_theme(data.theme);
    const saved_settings = await fs.readFile(settingsFilePath, 'utf8').then(JSON.parse).catch(() => ({}));
    await fs.writeFile(settingsFilePath, JSON.stringify({ ...saved_settings, ...data }, null, 2), 'utf8');
    return { success: true };
  } catch (error) {
    console.error('Failed to save settings:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.on('relaunch-app', () => {
  app.relaunch();
  app.exit(0);
});

ipcMain.on('show-window', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

ipcMain.handle('get-version', () => {
  return app.getVersion();
});

// Auto Updater IPC Handlers
autoUpdater.autoDownload = false;

function clean_updater_error(err) {
  let msg = err ? (err.message || String(err)) : 'Unknown error';
  if (msg.includes('latest.yml') && (msg.includes('404') || msg.includes('not found'))) {
    return 'Update metadata (latest.yml) is missing from the GitHub release.';
  }
  if (msg.includes('.exe') && (msg.includes('404') || msg.includes('not found'))) {
    return 'Update installer (.exe) is missing from the GitHub release.';
  }
  if (msg.includes('HttpError')) {
    return msg.split('\n')[0];
  }
  return msg;
}

const cleanUpdaterError = clean_updater_error;

ipcMain.handle('check-for-updates', () => {
  return new Promise((resolve) => {
    const on_available = (info) => { cleanup(); resolve({ available: true, info }); };
    const on_not_available = () => { cleanup(); resolve({ available: false }); };
    const on_error = (err) => { cleanup(); resolve({ available: false, error: clean_updater_error(err) }); };
    
    const cleanup = () => {
      autoUpdater.removeListener('update-available', on_available);
      autoUpdater.removeListener('update-not-available', on_not_available);
      autoUpdater.removeListener('error', on_error);
    };

    autoUpdater.once('update-available', on_available);
    autoUpdater.once('update-not-available', on_not_available);
    autoUpdater.once('error', on_error);

    try {
      if (!app.isPackaged) {
        cleanup();
        resolve({ available: false, error: 'App is not packaged' });
        return;
      }
      autoUpdater.checkForUpdates().catch(err => {
        cleanup();
        resolve({ available: false, error: clean_updater_error(err) });
      });
    } catch (e) {
      cleanup();
      resolve({ available: false, error: e.message });
    }
  });
});

let is_downloading_update = false;

function report_download_error(err) {
  if (!is_downloading_update) return;
  is_downloading_update = false;
  const error_msg = clean_updater_error(err);
  console.error('Failed to download update:', error_msg);
  const [main_window] = BrowserWindow.getAllWindows();
  if (main_window) main_window.webContents.send('update-error', error_msg);
}

ipcMain.on('download-update', () => {
  is_downloading_update = true;
  try {
    autoUpdater.downloadUpdate().catch(report_download_error);
  } catch (err) {
    report_download_error(err);
  }
});

autoUpdater.on('error', report_download_error);

autoUpdater.on('download-progress', (progressObj) => {
  const windows = BrowserWindow.getAllWindows();
  if (windows.length > 0) {
    windows[0].webContents.send('update-progress', progressObj.percent);
  }
});

autoUpdater.on('update-downloaded', () => {
  const windows = BrowserWindow.getAllWindows();
  if (windows.length > 0) {
    windows[0].webContents.send('update-downloaded');
  }
});

ipcMain.on('install-update', () => {
  autoUpdater.quitAndInstall();
});
