import { app, BrowserWindow, dialog } from 'electron';
import path from 'node:path';
import { closeDatabase, openDatabase } from './db/connection';
import { runMigrationsAndSeed } from './db/migrator';
import { registerAllIpc } from './ipc';

let mainWindow: BrowserWindow | null = null;

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    try {
      const dbPath = path.join(app.getPath('userData'), 'shop.db');
      const db = openDatabase(dbPath);
      const migrationsDir = path.join(__dirname, 'db', 'migrations');
      runMigrationsAndSeed(db, migrationsDir);
      registerAllIpc();
      createMainWindow();
    } catch (error) {
      const message = error instanceof Error ? error.stack ?? error.message : String(error);
      console.error('Database Startup Error:', message);
      dialog.showErrorBox('Database Startup Error', `Failed to initialize shop database.\n\n${message}`);
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      closeDatabase();
      app.quit();
    }
  });
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1100,
    minHeight: 700,
    title: 'Shubham Mobile — Sleek Bill',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

