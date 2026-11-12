import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { closeDatabase, openDatabase } from './db/connection';
import { runMigrationsAndSeed } from './db/migrator';
import { registerAllIpc } from './ipc';
import { setStartupStatus } from './ipc/system';
import { checkExistingDatabaseHealth } from './lib/backupEngine';
import { performAutoBackupOnStartup } from './services/backup';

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
    const dbPath = path.join(app.getPath('userData'), 'shop.db');
    try {
      const health = checkExistingDatabaseHealth(dbPath);
      if (!health.ok) {
        throw new Error(health.error || 'Database integrity check failed.');
      }

      const db = openDatabase(dbPath);
      const migrationsDir = path.join(__dirname, 'db', 'migrations');
      runMigrationsAndSeed(db, migrationsDir);

      setStartupStatus({ dbHealthy: true, dbError: null, dbPath });
      void performAutoBackupOnStartup();
    } catch (error) {
      closeDatabase();
      const message = error instanceof Error ? error.message : String(error);
      console.error('Database Startup Recovery Mode:', message);
      setStartupStatus({ dbHealthy: false, dbError: message, dbPath });
    }

    registerAllIpc();
    createMainWindow();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      closeDatabase();
      app.quit();
    }
  });
}

function createMainWindow(): void {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1100,
    minHeight: 700,
    title: 'Shubham Mobile — Sleek Bill',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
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
