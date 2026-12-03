const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dntDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  getServerInfo: () => ipcRenderer.invoke('dnt:get-server-info'),
  openAudienceWindow: () => ipcRenderer.invoke('dnt:open-audience-window'),
  openDataFolder: () => ipcRenderer.invoke('dnt:open-data-folder'),
  toggleFullscreen: () => ipcRenderer.invoke('dnt:toggle-fullscreen'),
});
