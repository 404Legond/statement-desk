const { app, BrowserWindow, dialog, shell } = require("electron");
const path = require("node:path");

let autoUpdater;
try {
  ({ autoUpdater } = require("electron-updater"));
} catch (_) {
  autoUpdater = null;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1050,
    minHeight: 700,
    show: false,
    backgroundColor: "#f7f8fa",
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
  if (app.isPackaged) win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  else win.loadURL("http://127.0.0.1:5173");
}

function setupUpdates() {
  if (!app.isPackaged || !autoUpdater) return;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("update-available", async (info) => {
    const result = await dialog.showMessageBox({ type: "info", buttons: ["Download update", "Later"], defaultId: 0, cancelId: 1, title: "Statement Desk update", message: `Version ${info.version} is available.` });
    if (result.response === 0) autoUpdater.downloadUpdate().catch(() => {});
  });
  autoUpdater.on("update-downloaded", () => dialog.showMessageBox({ type: "info", buttons: ["Restart now", "Later"], title: "Update ready", message: "The update is ready. Your current version will remain available if installation is postponed." }).then(({ response }) => { if (response === 0) autoUpdater.quitAndInstall(); }));
  autoUpdater.checkForUpdates().catch(() => {});
}

app.whenReady().then(() => { createWindow(); setupUpdates(); app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); }); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
