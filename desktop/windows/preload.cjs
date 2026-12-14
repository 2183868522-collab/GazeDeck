'use strict';

const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('gazeDeckDesktop', {
  ensureSoundCraft: () => ipcRenderer.invoke('soundcraft:ensure'),
  project: () => ipcRenderer.invoke('soundcraft:project'),
  chooseProject: () => ipcRenderer.invoke('soundcraft:choose'),
  useDemo: () => ipcRenderer.invoke('soundcraft:demo'),
});
