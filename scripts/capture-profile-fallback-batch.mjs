import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const [, , chrome, manifestPath, timesArg, concurrencyArg] = process.argv;
if (!chrome || !manifestPath) {
  throw new Error('usage: node capture-profile-fallback-batch.mjs <chrome> <manifest.json> [times-csv] [concurrency]');
}

const times = (timesArg || '500,1800,3100,4400,5700,7000,8300,9600')
  .split(',')
  .map(Number)
  .filter(Number.isFinite);
const concurrency = Math.max(1, Math.min(8, Number(concurrencyArg || 4) || 4));
const manifestSource = await fs.readFile(manifestPath, 'utf8');
const manifest = JSON.parse(manifestSource.charCodeAt(0) === 0xfeff ? manifestSource.slice(1) : manifestSource);

if (!Array.isArray(manifest) || manifest.length === 0) {
  throw new Error('fallback capture manifest must contain at least one surface');
}
if (times.length < 2 || times.some((value, index) => index > 0 && value <= times[index - 1])) {
  throw new Error('frame times must be strictly increasing');
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

class CdpSocket {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.sequence = 0;
    this.pending = new Map();
    this.waiters = new Map();
  }

  async open() {
    this.ws = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
        else pending.resolve(message.result);
        return;
      }
      if (!message.method || !this.waiters.has(message.method)) return;
      const waiters = this.waiters.get(message.method);
      this.waiters.delete(message.method);
      for (const resolve of waiters) resolve(message.params);
    });
    this.ws.addEventListener('close', () => {
      for (const pending of this.pending.values()) {
        pending.reject(new Error('CDP socket closed'));
      }
      this.pending.clear();
    });
  }

  call(method, params = {}) {
    if (!this.ws) throw new Error('CDP socket is not open');
    return new Promise((resolve, reject) => {
      const id = ++this.sequence;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  waitFor(method) {
    return new Promise(resolve => {
      const waiters = this.waiters.get(method) || [];
      waiters.push(resolve);
      this.waiters.set(method, waiters);
    });
  }

  close() {
    try {
      this.ws?.close();
    } catch {}
  }
}

async function withTimeout(promise, milliseconds, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(label + ' timed out')), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function waitForDevTools(profileDir) {
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  for (let attempt = 0; attempt < 800; attempt += 1) {
    try {
      const lines = (await fs.readFile(portFile, 'utf8')).trim().split(/\r?\n/);
      const port = Number(lines[0]);
      if (port && lines[1]) return { port, browserPath: lines[1] };
    } catch {}
    await delay(25);
  }
  throw new Error('Chrome did not publish DevToolsActivePort');
}

async function waitForTarget(port, targetId) {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const targets = await fetch('http://127.0.0.1:' + port + '/json/list')
      .then(response => response.json())
      .catch(() => []);
    const target = targets.find(candidate => candidate.id === targetId);
    if (target?.webSocketDebuggerUrl) return target;
    await delay(25);
  }
  throw new Error('Chrome page target was not available: ' + targetId);
}

async function closeBrowser(port, browserPath) {
  const socket = new CdpSocket('ws://127.0.0.1:' + port + browserPath);
  try {
    await socket.open();
    socket.call('Browser.close').catch(() => undefined);
    await delay(100);
  } catch {
    // Process termination below is the final fallback.
  } finally {
    socket.close();
  }
}

const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'profile-fallback-batch-'));

const browser = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-dev-shm-usage',
    '--disable-extensions',
    '--disable-features=Translate,MediaRouter,OptimizationHints',
    '--disable-gpu',
    '--disable-sync',
    '--hide-scrollbars',
    '--metrics-recording-only',
    '--mute-audio',
    '--no-first-run',
    '--no-sandbox',
    '--force-device-scale-factor=1',
    '--window-size=720,1000',
    '--remote-debugging-port=0',
    '--user-data-dir=' + profileDir,
    'about:blank',
  ],
  { stdio: 'ignore' },
);

let devTools;
let browserSocket;

const screenshotConcurrency = Math.max(1, Math.min(2, concurrency));
let activeScreenshots = 0;
const screenshotWaiters = [];

async function withScreenshotSlot(operation) {
  if (activeScreenshots >= screenshotConcurrency) {
    await new Promise(resolve => screenshotWaiters.push(resolve));
  }
  activeScreenshots += 1;
  try {
    return await operation();
  } finally {
    activeScreenshots -= 1;
    const next = screenshotWaiters.shift();
    if (next) next();
  }
}

async function captureSurface(entry) {
  const sourcePath = path.resolve(entry.sourcePath);
  const outputDir = path.resolve(entry.outputDir);
  const height = Number(entry.height);
  if (!Number.isFinite(height) || height < 1) throw new Error('invalid height for ' + sourcePath);

  await fs.rm(outputDir, { recursive: true, force: true });
  await fs.mkdir(outputDir, { recursive: true });

  let targetId;
  let pageSocket;
  try {
    ({ targetId } = await browserSocket.call('Target.createTarget', { url: 'about:blank', background: true }));
    const target = await withTimeout(waitForTarget(devTools.port, targetId), 10000, 'page target discovery');
    pageSocket = new CdpSocket(target.webSocketDebuggerUrl);
    await pageSocket.open();
    await pageSocket.call('Page.enable');
    await pageSocket.call('Runtime.enable');
    await pageSocket.call('Emulation.setDeviceMetricsOverride', {
      width: 720,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const loaded = pageSocket.waitFor('Page.loadEventFired');
    await pageSocket.call('Page.navigate', { url: pathToFileURL(sourcePath).href });
    await Promise.race([loaded, delay(1500)]);

    const animationModel = await pageSocket.call('Runtime.evaluate', {
      expression: `(() => {
        const root = document.documentElement;
        if (document.scripts.length > 0) {
          return { seekable: false, reason: 'script-driven animation' };
        }
        const hasSvgTimeline = typeof root.pauseAnimations === 'function' &&
          typeof root.setCurrentTime === 'function';
        const webAnimations = document.getAnimations();
        if (!hasSvgTimeline && webAnimations.length === 0) {
          return { seekable: false, reason: 'no seekable animation timeline' };
        }
        if (hasSvgTimeline) root.pauseAnimations();
        for (const animation of webAnimations) animation.pause();
        return { seekable: true, hasSvgTimeline, webAnimationCount: webAnimations.length };
      })()`,
      returnByValue: true,
    });
    if (!animationModel.result?.value?.seekable) {
      throw new Error(
        'direct animation seeking unavailable: ' +
        (animationModel.result?.value?.reason || 'unknown animation model'),
      );
    }

    for (let index = 0; index < times.length; index += 1) {
      const milliseconds = times[index];
      await pageSocket.call('Runtime.evaluate', {
        expression: `(() => {
          const milliseconds = ${JSON.stringify(milliseconds)};
          const root = document.documentElement;
          if (typeof root.setCurrentTime === 'function') {
            root.setCurrentTime(milliseconds / 1000);
          }
          for (const animation of document.getAnimations()) {
            animation.pause();
            animation.currentTime = milliseconds;
          }
          root.getBoundingClientRect();
          return true;
        })()`,
      });

      const screenshot = await withScreenshotSlot(() =>
        withTimeout(
          pageSocket.call('Page.captureScreenshot', {
            format: 'png',
            fromSurface: true,
          }),
          12000,
          'screenshot capture',
        )
      );
      const frame = path.join(outputDir, 'frame-' + String(index).padStart(2, '0') + '.png');
      await fs.writeFile(frame, Buffer.from(screenshot.data, 'base64'));
    }
  } finally {
    pageSocket?.close();
    if (targetId) {
      await browserSocket.call('Target.closeTarget', { targetId }).catch(() => undefined);
    }
  }
}

try {
  devTools = await withTimeout(waitForDevTools(profileDir), 22000, 'Chrome startup');
  browserSocket = new CdpSocket('ws://127.0.0.1:' + devTools.port + devTools.browserPath);
  await browserSocket.open();

  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, manifest.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= manifest.length) return;
      let lastError;
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          await captureSurface(manifest[index]);
          lastError = null;
          break;
        } catch (error) {
          lastError = error;
          if (attempt < 2) await delay(200 * attempt);
        }
      }
      if (lastError) {
        throw new Error(manifest[index].sourcePath + ': ' + lastError.message);
      }
    }
  });
  await Promise.all(workers);
} finally {
  browserSocket?.close();
  if (devTools) await closeBrowser(devTools.port, devTools.browserPath);
  await Promise.race([
    new Promise(resolve => browser.once('exit', resolve)),
    delay(1200),
  ]);
  if (browser.exitCode === null) browser.kill('SIGKILL');
  await fs.rm(profileDir, { recursive: true, force: true }).catch(() => undefined);
}
