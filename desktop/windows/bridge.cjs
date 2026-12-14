'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { createInterface } = require('node:readline');

class DesktopBridge {
  constructor(resources, soundPort) {
    this.resources = resources;
    this.soundPort = soundPort;
    this.key = randomBytes(32).toString('hex');
  }

  async start() {
    const exe = path.join(this.resources, 'python', 'python.exe');
    const script = path.join(this.resources, 'bridge', 'desktop_bridge.py');
    const child = spawn(exe, ['-I', '-B', '-u', script, String(this.soundPort)], {
      cwd: path.dirname(script), windowsHide: true,
      env: { ...process.env, GAZEDECK_BRIDGE_KEY: this.key }, stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;
    this.finished = new Promise(resolve => { child.once('exit', resolve); child.once('error', resolve); });
    const lines = createInterface({ input: child.stdout });
    let diagnostic = '';
    child.stderr.on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-1200); });
    child.stdin.on('error', () => {});
    try {
      const port = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('The local service did not start in time.')), 12000);
        lines.once('line', line => {
          clearTimeout(timer);
          try {
            const { port } = JSON.parse(line);
            if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid service port');
            resolve(port);
          } catch (error) { reject(error); }
        });
        child.once('error', error => { clearTimeout(timer); reject(error); });
        child.once('exit', () => { clearTimeout(timer); reject(new Error(diagnostic || 'Local service exited.')); });
      });
      this.base = 'http://127.0.0.1:' + port;
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  async forward(request, url) {
    const headers = new Headers({ 'X-GazeDeck-Session': this.key });
    for (const name of ['content-type', 'x-gazedeck-filename']) {
      if (request.headers.has(name)) headers.set(name, request.headers.get(name));
    }
    const options = { method: request.method, headers, signal: request.signal, redirect: 'error' };
    if (request.body) {
      // Chromium supplies a stream. The Python library enforces the exact byte count.
      const size = request.headers.get('content-length') || request.headers.get('x-gazedeck-size');
      if (size && /^\d{1,10}$/.test(size)) {
        headers.set('content-length', size);
        options.body = request.body;
        options.duplex = 'half';
      } else {
        if (headers.get('content-type') !== 'application/json') return new Response(null, { status: 411 });
        options.body = await request.arrayBuffer();
      }
    }
    const reply = await fetch(this.base + url.pathname + url.search, options);
    return new Response(reply.body, { status: reply.status, headers: {
      'content-type': reply.headers.get('content-type') || 'application/json',
      'cache-control': 'no-store',
    } });
  }

  async stop() {
    const child = this.child;
    if (!child) return;
    this.child = null;
    child.stdin.end();
    const timer = setTimeout(() => { if (child.exitCode === null) child.kill(); }, 2000);
    try { await this.finished; } finally { clearTimeout(timer); }
  }
}
module.exports = { DesktopBridge };
