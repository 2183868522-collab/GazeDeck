'use strict';

const { app, BrowserWindow, dialog, ipcMain, net, protocol, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { DesktopBridge } = require('./bridge.cjs');
const { SoundCraftLauncher } = require('./soundcraft.cjs');

const origin = 'gazedeck://workbench';
const home = path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'GazeDeck', 'Desktop');
const resources = process.resourcesPath;
app.setName('GazeDeck');
require('node:fs').mkdirSync(home, { recursive: true });
app.setPath('userData', home);
app.setAppUserModelId('GazeDeck.Desktop');
protocol.registerSchemesAsPrivileged([{ scheme: 'gazedeck', privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true,
} }]);
const trusted = value => {
  try { const u = new URL(value); return u.protocol === 'gazedeck:' && u.host === 'workbench' && !u.username && !u.password; }
  catch { return false; }
};
const mime = { '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml',
  '.html':'text/html; charset=utf-8', '.wasm':'application/wasm', '.json':'application/json',
  '.woff2':'font/woff2', '.task':'application/octet-stream' };

let win, bridge, quitting = false, clean = false;
function focusWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

async function start() {
  await fs.mkdir(home, { recursive: true });
  const port = Number(app.commandLine.getSwitchValue('soundcraft-port') || 7979);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SoundCraft port');
  bridge = new DesktopBridge(resources, port);
  await bridge.start();
  if (quitting) return;
  const sound = new SoundCraftLauncher(resources, home, bridge);
  const root = path.resolve(resources, 'web');
  protocol.handle('gazedeck', async req => {
    if (!trusted(req.url)) return new Response(null, { status: 403 });
    const u = new URL(req.url);
    try {
      if (u.pathname === '/api/soundcraft' || u.pathname.startsWith('/api/soundcraft/'))
        return await bridge.forward(req, u);
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405 });
      const file = path.resolve(root, '.' + decodeURIComponent(u.pathname));
      if (!file.startsWith(root + path.sep)) return new Response(null, { status: 404 });
      const result = await net.fetch(pathToFileURL(file).href);
      if (!result.ok) return new Response(null, { status: 404 });
      return new Response(req.method === 'HEAD' ? null : result.body, { headers: {
        'content-type': mime[path.extname(file)] || 'application/octet-stream',
        'x-content-type-options':'nosniff',
      } });
    } catch (error) {
      return Response.json({ ok:false, error:{ code:'desktop_io', message:'本地资源或服务暂时不可用。' } }, {status:503});
    }
  });

  const allowedMedia = new Set();
  const view = session.defaultSession;
  view.setPermissionCheckHandler((wc, permission, from, details) => {
    if (!trusted(from) || wc !== win?.webContents) return false;
    if (permission === 'media') return allowedMedia.has(details.mediaType);
    return ['persistent-storage', 'fullscreen'].includes(permission);
  });
  view.setPermissionRequestHandler(async (wc, permission, done, details) => {
    if (!win || wc !== win.webContents || !trusted(details.requestingUrl || wc.getURL())) return done(false);
    if (permission !== 'media') return done(['persistent-storage', 'fullscreen'].includes(permission));
    const types = details.mediaTypes || [];
    if (!types.length || types.some(t => t !== 'video' && t !== 'audio')) return done(false);
    if (types.every(t => allowedMedia.has(t))) return done(true);
    const en = await wc.executeJavaScript("document.documentElement.lang === 'en'").catch(() => false);
    if (!win || win.isDestroyed()) return done(false);
    const dev = types.map(t => t === 'video' ? (en ? 'camera' : '摄像头') : (en ? 'microphone' : '麦克风')).join(' / ');
    const answer = await dialog.showMessageBox(win, { type:'question', title:'GazeDeck',
      message: en ? 'Allow GazeDeck to use your ' + dev + ' for this session?' : '允许 GazeDeck 在本次使用期间访问' + dev + '吗？',
      buttons:en ? ['Allow','Cancel'] : ['允许','取消'], defaultId:0, cancelId:1 }).catch(() => ({response:1}));
    if (answer.response === 0) types.forEach(t => allowedMedia.add(t));
    done(answer.response === 0);
  });

  win = new BrowserWindow({ title:'GazeDeck', width:1440, height:900, minWidth:820, minHeight:600,
    backgroundColor:'#EFF2F3', autoHideMenuBar:true, show:false, icon:path.join(resources, 'gazedeck.ico'),
    webPreferences:{ sandbox:true, nodeIntegration:false, contextIsolation:true, preload:path.join(__dirname, 'preload.cjs') } });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({ action:'deny' }));
  win.webContents.on('will-navigate', (event, url) => { if (!trusted(url)) event.preventDefault(); });
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  for (const [channel, run] of Object.entries({
    ensure:() => sound.ensure(), project:() => sound.project(),
    choose:() => sound.choose(win), demo:() => sound.useDemo(),
  })) {
    ipcMain.handle('soundcraft:' + channel, (event) => {
      if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame
          || !trusted(event.senderFrame.url)) throw new Error('Desktop window required');
      return run();
    });
  }
  win.once('ready-to-show', focusWindow);
  win.on('closed', () => { win = null; });
  await win.loadURL(origin + '/index.html');
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', focusWindow);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', event => {
    if (clean || !bridge) return;
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    bridge.stop().finally(() => { clean = true; app.quit(); });
  });
  app.whenReady().then(start).catch(error => {
    if (!quitting) dialog.showErrorBox('GazeDeck', '无法启动桌面应用 / Unable to start GazeDeck.\n' + error.message);
    app.quit();
  });
}
