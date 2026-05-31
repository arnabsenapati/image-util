import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  saveImage: (dataUrl, defaultFilename) => ipcRenderer.invoke('save-image', { dataUrl, defaultFilename })
});
