import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import fs from 'node:fs';

// Configuration persistence setup
const CONFIG_FILE = path.join(app.getPath('userData'), 'config.json');

let config = {
  lastOpenFolder: '',
  lastLeftFolder: '',
  lastRightFolder: ''
};

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
      config = { ...config, ...JSON.parse(data) };
    }
  } catch (error) {
    console.error('Failed to load config:', error);
  }
}

function saveConfig() {
  try {
    // Ensure parent directory exists (just in case)
    const dir = path.dirname(CONFIG_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
  } catch (error) {
    console.error('Failed to save config:', error);
  }
}

// Load config immediately on startup
loadConfig();

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

const createWindow = () => {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 1100,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // and load the index.html of the app.
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`));
  }

  // Open the DevTools.
  mainWindow.webContents.openDevTools();
};

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  createWindow();

  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and import them here.

// Native open file dialog IPC handler
ipcMain.handle('open-file-dialog', async () => {
  let defaultPath = config.lastOpenFolder;
  if (!defaultPath || !fs.existsSync(defaultPath)) {
    defaultPath = app.getPath('pictures');
  }

  const { filePaths, canceled } = await dialog.showOpenDialog({
    title: 'Select PNG Image to Split',
    defaultPath: defaultPath,
    filters: [
      { name: 'PNG Images', extensions: ['png'] }
    ],
    properties: ['openFile']
  });

  if (canceled || filePaths.length === 0) {
    return { success: false, reason: 'canceled' };
  }

  const filePath = filePaths[0];
  try {
    const data = await fs.promises.readFile(filePath);
    const dataUrl = `data:image/png;base64,${data.toString('base64')}`;
    
    // Save folder path to config
    config.lastOpenFolder = path.dirname(filePath);
    saveConfig();
    
    return { 
      success: true, 
      dataUrl, 
      name: path.basename(filePath), 
      path: filePath 
    };
  } catch (error) {
    console.error('Failed to read selected file:', error);
    return { success: false, reason: error.message };
  }
});

// Update last open folder when loaded via drag-and-drop
ipcMain.handle('update-last-open-folder', async (event, filePath) => {
  if (filePath) {
    try {
      config.lastOpenFolder = path.dirname(filePath);
      saveConfig();
      return { success: true };
    } catch (e) {
      console.error('Failed to update last open folder:', e);
    }
  }
  return { success: false };
});

// Save image with part path persistence
ipcMain.handle('save-image', async (event, { dataUrl, defaultFilename, part }) => {
  let targetFolder = '';
  if (part === 'part1') {
    targetFolder = config.lastLeftFolder;
  } else if (part === 'part2') {
    targetFolder = config.lastRightFolder;
  }

  if (!targetFolder || !fs.existsSync(targetFolder)) {
    targetFolder = app.getPath('pictures');
  }

  const defaultPath = path.join(targetFolder, defaultFilename);

  const { filePath, canceled } = await dialog.showSaveDialog({
    title: part === 'part1' ? 'Save Left/Top Split Image' : 'Save Right/Bottom Split Image',
    defaultPath: defaultPath,
    filters: [
      { name: 'PNG Images', extensions: ['png'] }
    ]
  });

  if (canceled || !filePath) {
    return { success: false, reason: 'canceled' };
  }

  try {
    const base64Data = dataUrl.replace(/^data:image\/png;base64,/, "");
    await fs.promises.writeFile(filePath, base64Data, 'base64');
    
    // Update folder location config
    const folderPath = path.dirname(filePath);
    if (part === 'part1') {
      config.lastLeftFolder = folderPath;
    } else if (part === 'part2') {
      config.lastRightFolder = folderPath;
    }
    saveConfig();

    return { success: true, filePath };
  } catch (error) {
    console.error('Failed to save file:', error);
    return { success: false, reason: error.message };
  }
});

// Quick Save directly to default folders with path/overwrite prompts
ipcMain.handle('quick-save', async (event, { dataUrl1, dataUrl2, filename }) => {
  if (!config.lastLeftFolder || !config.lastRightFolder) {
    return { success: false, reason: 'no-locations' };
  }

  const path1 = path.join(config.lastLeftFolder, filename);
  const path2 = path.join(config.lastRightFolder, filename);

  // 1. Pop up confirmation dialog detailing destination paths
  const { response } = await dialog.showMessageBox({
    type: 'question',
    buttons: ['Save Both', 'Cancel'],
    defaultId: 0,
    title: 'Confirm Quick Save',
    message: `Save split images to your default folders?\n\nPart 1 (Left/Top): ${path1}\nPart 2 (Right/Bottom): ${path2}`,
    cancelId: 1
  });

  if (response !== 0) {
    return { success: false, reason: 'canceled' };
  }

  let save1 = true;
  let save2 = true;

  // 2. Check if file 1 already exists, ask if we should overwrite
  if (fs.existsSync(path1)) {
    const { response: overwriteRes } = await dialog.showMessageBox({
      type: 'warning',
      buttons: ['Yes, Overwrite', 'No, Skip'],
      defaultId: 1,
      title: 'Confirm Overwrite - Part 1',
      message: `The file already exists:\n${path1}\n\nDo you want to overwrite it?`,
      cancelId: 1
    });
    if (overwriteRes !== 0) {
      save1 = false;
    }
  }

  // 3. Check if file 2 already exists, ask if we should overwrite
  if (fs.existsSync(path2)) {
    const { response: overwriteRes } = await dialog.showMessageBox({
      type: 'warning',
      buttons: ['Yes, Overwrite', 'No, Skip'],
      defaultId: 1,
      title: 'Confirm Overwrite - Part 2',
      message: `The file already exists:\n${path2}\n\nDo you want to overwrite it?`,
      cancelId: 1
    });
    if (overwriteRes !== 0) {
      save2 = false;
    }
  }

  // If both are skipped/cancelled
  if (!save1 && !save2) {
    return { success: false, reason: 'all-skipped' };
  }

  const results = { success: true, saved1: false, saved2: false, path1, path2 };

  try {
    if (save1) {
      const base64Data1 = dataUrl1.replace(/^data:image\/png;base64,/, "");
      await fs.promises.writeFile(path1, base64Data1, 'base64');
      results.saved1 = true;
    }
    if (save2) {
      const base64Data2 = dataUrl2.replace(/^data:image\/png;base64,/, "");
      await fs.promises.writeFile(path2, base64Data2, 'base64');
      results.saved2 = true;
    }
    return results;
  } catch (error) {
    console.error('Failed to quick save files:', error);
    return { success: false, reason: error.message };
  }
});
