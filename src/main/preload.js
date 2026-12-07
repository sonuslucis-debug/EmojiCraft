'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('emojiCraft', {
  copyText: (text) => ipcRenderer.invoke('clipboard:write', text),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  getTheme: () => ipcRenderer.invoke('prefs:get'),
  setTheme: (theme) => ipcRenderer.invoke('prefs:set-theme', theme),
});
