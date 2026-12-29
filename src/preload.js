const { contextBridge, ipcRenderer } = require('electron');

const calls = ['state', 'hide', 'openPanel', 'select', 'logs', 'refreshMe', 'refreshPlayer', 'setMine', 'setView', 'addCharacter', 'removeCharacter', 'copyName', 'setFilter', 'setWeight', 'setTextSize', 'setKey', 'setKeyRange', 'clearLeft', 'setNormalWindow', 'paste', 'saveKey', 'testKey', 'pickFolder', 'installAddon', 'quit', 'update', 'open'];
contextBridge.exposeInMainWorld('api', {
  ...Object.fromEntries(calls.map((name) => [name, (...args) => ipcRenderer.invoke(name, ...args)])),
  mac: process.platform === 'darwin',
  windows: process.platform === 'win32',
  onState: (show) => ipcRenderer.on('state', (_event, state) => show(state)),
});
