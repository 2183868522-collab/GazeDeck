'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { dialog } = require('electron');
const { soundcraftVersion } = require('./package.json');

function listening(port) {
  return new Promise(resolve => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const finish = result => { socket.destroy(); resolve(result); };
    socket.setTimeout(500, () => finish(true));
    socket.once('connect', () => finish(true));
    socket.once('error', error => finish(error.code !== 'ECONNREFUSED'));
  });
}

class SoundCraftLauncher {
  constructor(resources, home, bridge) {
    this.resources = resources;
    this.home = home;
    this.bridge = bridge;
    this.settings = path.join(home, 'project.json');
    this.demo = path.join(home, 'Demo', 'GazeDeck Demo.scraft');
  }

  async project() {
    let value;
    try { value = JSON.parse(await fs.readFile(this.settings, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw new Error('无法读取已保存的工程位置。'); }
    if (value != null && (typeof value.path !== 'string' || !path.isAbsolute(value.path)
        || path.extname(value.path).toLowerCase() !== '.scraft')) throw new Error('已保存的工程路径无效。');
    return value ? { demo: false, path: value.path } : { demo: true, path: this.demo };
  }

  async choose(win) {
    const result = await dialog.showOpenDialog(win, { properties: ['openFile'],
      filters: [{ name: 'SoundCraft Project', extensions: ['scraft'] }] });
    if (result.canceled) return null;
    const chosen = result.filePaths[0];
    if (path.extname(chosen).toLowerCase() !== '.scraft' || !(await fs.stat(chosen)).isFile())
      throw new Error('请选择有效的 .scraft 工程文件。');
    const temporary = this.settings + '.tmp';
    await fs.writeFile(temporary, JSON.stringify({ path: chosen }), 'utf8');
    await fs.rename(temporary, this.settings);
    return this.project();
  }

  async useDemo() {
    await fs.rm(this.settings, { force: true });
    return this.project();
  }

  async prepareDemo() {
    const dir = path.dirname(this.demo);
    try { await fs.access(this.demo); return; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    // Publish the complete project and audio together. Never replace a user's edits.
    const stage = await fs.mkdtemp(path.join(this.home, 'demo-import-'));
    try {
      await fs.cp(path.join(this.resources, 'demo'), stage, { recursive: true });
      try { await fs.rename(stage, dir); }
      catch (error) {
        if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error.code)) throw error;
        throw new Error('示例目录已存在但缺少工程文件，请在连接诊断中选择其他工程。');
      }
    } finally { await fs.rm(stage, { recursive: true, force: true }); }
  }

  ensure() {
    if (!this.starting) this.starting = this.open().finally(() => { this.starting = null; });
    return this.starting;
  }

  async available() {
    let status;
    try {
      const r = await fetch(this.bridge.base + '/api/soundcraft/status', {
        headers: { 'X-GazeDeck-Session': this.bridge.key }, signal: AbortSignal.timeout(2500),
      });
      const value = await r.json();
      if (!r.ok || !value.ok || typeof value.result?.playing !== 'boolean') return false;
      status = value.result;
    } catch { return false; }
    if (status.soundcraft_updates?.version !== soundcraftVersion || status.soundcraft_updates.startup_check !== false) {
      throw new Error('当前端口运行的是其他版本的 SoundCraft。请保存并关闭它，再点「重试连接」以打开配套控制版。');
    }
    return true;
  }

  async open() {
    const port = this.bridge.soundPort;
    if (await listening(port)) {
      if (await this.available()) return;
      throw new Error('SoundCraft 控制端口已被占用。请核对运行中的 SoundCraft，再重试连接。');
    }
    const selected = await this.project();
    if (selected.demo) await this.prepareDemo();
    try { await fs.access(selected.path); }
    catch { throw new Error('找不到已保存的工程，请在连接诊断中重新选择工程。'); }
    const exe = path.join(this.resources, 'soundcraft', 'soundcraft.exe');
    if (!this.player || this.player.exitCode !== null || this.player.signalCode) {
      // The DAW owns an editable document and can outlive the control panel.
      const child = spawn(exe, ['--control', String(port), selected.path], {
        cwd: path.dirname(selected.path), stdio: 'ignore', windowsHide: false,
        env: { ...process.env, SOUNDCRAFT_CONFIG_DIR: path.join(this.home, 'SoundCraft') },
      });
      this.player = child;
      await new Promise((resolve, reject) => {
        child.once('spawn', resolve);
        child.once('error', error => { this.player = null; reject(error); });
      });
      child.unref();
    }
    const deadline = Date.now() + 25000;
    do {
      if (await this.available()) return;
      if (!this.player || this.player.exitCode !== null) break;
      await delay(350);
    } while (Date.now() < deadline);
    throw new Error('SoundCraft 尚未就绪。请查看其工程或音频设备提示，再重试连接。');
  }
}
module.exports = { SoundCraftLauncher };
