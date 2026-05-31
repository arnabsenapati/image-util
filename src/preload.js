import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  updateLastOpenFolder: (filePath) => ipcRenderer.invoke('update-last-open-folder', filePath),
  saveImage: (dataUrl, defaultFilename, part) => ipcRenderer.invoke('save-image', { dataUrl, defaultFilename, part }),
  quickSave: (dataUrl1, dataUrl2, filename) => ipcRenderer.invoke('quick-save', { dataUrl1, dataUrl2, filename })
});
