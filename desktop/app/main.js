const { app, BrowserWindow, session, Menu, systemPreferences, shell } = require('electron');
const path = require('path');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
function create() {
  const win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 800, minHeight: 450, backgroundColor: '#020403',
    title: 'Lullaby Shift', autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false }
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type === 'keyDown' && (i.key === 'F11' || (i.key === 'Enter' && i.alt))) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  const ext = u => { if (/^https:\/\//.test(u)) shell.openExternal(u); };
  win.webContents.setWindowOpenHandler(({ url }) => { ext(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { e.preventDefault(); ext(url); });
  win.loadFile(path.join(__dirname, 'index.html'));
}
async function softwareFallback() {
  // Chromium + Mesa llvmpipe (machines with no GPU driver) draws black blocks; SwiftShader does not.
  if (process.argv.some(a => a.startsWith('--use-angle'))) return false;
  let probe;
  try {
    probe = new BrowserWindow({ show: false, width: 64, height: 64, webPreferences: { sandbox: true } });
    await probe.loadURL('data:text/html,<canvas></canvas>');
    const r = String(await probe.webContents.executeJavaScript(
      "(() => { const g = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl'); if (!g) return ''; const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); })()"));
    probe.destroy(); probe = null;
    if (/llvmpipe|softpipe/i.test(r)) {
      app.relaunch({ args: process.argv.slice(1).concat(['--use-angle=swiftshader']) });
      app.exit(0); return true;
    }
  } catch (_) { if (probe) probe.destroy(); }
  return false;
}
app.whenReady().then(async () => {
  if (await softwareFallback()) return;
  Menu.setApplicationMenu(null);
  const ok = p => p === 'media' || p === 'fullscreen' || p === 'pointerLock';
  session.defaultSession.setPermissionRequestHandler((wc, p, cb) => cb(ok(p)));
  session.defaultSession.setPermissionCheckHandler((wc, p) => ok(p));
  create();
  started = true;
  // Ask for the microphone after the window is up: on a Mac the wait could otherwise outlast the probe window.
  if (process.platform === 'darwin') { try { await systemPreferences.askForMediaAccess('microphone'); } catch (_) {} }
});
// The GPU probe window closing must not quit the app before the game window exists (this closed the Mac app at once).
let started = false;
app.on('window-all-closed', () => { if (started) app.quit(); });
