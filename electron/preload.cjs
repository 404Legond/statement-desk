const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("statementDeskSync", {
  start: () => ipcRenderer.invoke("sync-start"),
  stop: () => ipcRenderer.invoke("sync-stop"),
});
