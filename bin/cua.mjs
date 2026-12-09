#!/usr/bin/env node
// cua — computer-use слой для DSH: окна, скриншоты, клики, ввод, ресайз.
// Два дисплея: :99 — виртуальный экран агента (Xvfb), :0 — живая сессия mango.
// Семантика (AT-SPI/agent-desktop) идёт первой, пиксели — fallback.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';

const sh = promisify(execFile);
const ART = join(homedir(), 'artifacts/cu');

const argv = process.argv.slice(2);
const cmd = argv[0];
const flag = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const displayNum = String(flag('display', process.env.CUA_DISPLAY || ':99')).replace(/^:/, '');
const agentDesktop = process.env.CUA_AGENT_DESKTOP || join(homedir(), '.agent/bin/agent-desktop');

function envFor(num) {
  const base = { ...process.env };
  if (num === '99') {
    return {
      ...base,
      DISPLAY: ':99',
      DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/agent-runtime/bus',
      XDG_RUNTIME_DIR: '/run/agent-runtime',
      XDG_CACHE_HOME: '/run/agent-runtime',
    };
  }
  const uid = process.getuid();
  return {
    ...base,
    DISPLAY: `:${num}`,
    DBUS_SESSION_BUS_ADDRESS: base.DBUS_SESSION_BUS_ADDRESS || `unix:path=/run/user/${uid}/bus`,
    XDG_RUNTIME_DIR: base.XDG_RUNTIME_DIR || `/run/user/${uid}`,
  };
}

const E = envFor(displayNum);

async function run(bin, args, opts = {}) {
  try {
    const { stdout, stderr } = await sh(bin, args, { env: E, maxBuffer: 32 << 20, ...opts });
    return { ok: true, stdout, stderr };
  } catch (e) {
    return { ok: false, stdout: e.stdout || '', stderr: e.stderr || String(e.message), code: e.code };
  }
}
const j = (o) => console.log(JSON.stringify(o, null, 2));
const fail = (msg, extra = {}) => { console.error(JSON.stringify({ ok: false, error: msg, ...extra })); process.exit(1); };

async function windows() {
  if (displayNum === '0') {
    const r = await run('mmsg', ['get', 'all-clients']);
    if (r.ok) {
      try {
        const d = JSON.parse(r.stdout);
        return (d.clients || []).map((c) => ({
          id: String(c.id ?? c.client_id ?? ''),
          title: c.title || '',
          app: c.appid || c.app_id || c.class || '',
          x: c.x, y: c.y, w: c.width, h: c.height,
          focus: Boolean(c.focus ?? c.focused),
        }));
      } catch { /* fallthrough */ }
    }
    const x = await run('wmctrl', ['-lGp']);
    if (!x.ok) return [];
    return x.stdout.trim().split('\n').filter(Boolean).map((l) => {
      const p = l.trim().split(/\s+/);
      return { id: p[0], pid: Number(p[2]), x: +p[3], y: +p[4], w: +p[5], h: +p[6], app: p[7] || '', title: p.slice(8).join(' ') };
    });
  }
  const r = await run('wmctrl', ['-lGp']);
  if (!r.ok) return [];
  return r.stdout.trim().split('\n').filter(Boolean).map((l) => {
    const p = l.trim().split(/\s+/);
    return { id: p[0], pid: Number(p[2]), x: +p[3], y: +p[4], w: +p[5], h: +p[6], app: p[7] || '', title: p.slice(8).join(' ') };
  });
}

async function focused() {
  if (displayNum === '0') {
    const r = await run('mmsg', ['get', 'focusing-client']);
    if (r.ok) return r.stdout.trim();
  }
  const r = await run('xdotool', ['getactivewindow', 'getwindowname']);
  return r.ok ? r.stdout.trim() : null;
}

async function shot(out) {
  await mkdir(dirname(out), { recursive: true });
  if (displayNum === '0') {
    const r = await run('grim', [out]);
    if (!r.ok) fail('grim failed', { stderr: r.stderr });
  } else {
    const r = await run('import', ['-window', 'root', out]);
    if (!r.ok) fail('import failed', { stderr: r.stderr });
  }
  const id = (await run('identify', ['-format', '%w %h', out])).stdout.trim().split(' ');
  return { path: out, width: Number(id[0]), height: Number(id[1]) };
}

async function annotate(file, wins) {
  const args = [];
  for (const [i, w] of wins.entries()) {
    if (!Number.isFinite(w.w) || w.w <= 0) continue;
    args.push('-stroke', '#ff3b30', '-strokewidth', '2', '-fill', 'none',
      '-draw', `rectangle ${w.x},${w.y} ${w.x + w.w},${w.y + w.h}`);
    args.push('-fill', '#ff3b30', '-stroke', 'none',
      '-draw', `text ${w.x + 4},${Math.max(14, w.y + 14)} '${i + 1}'`);
  }
  if (args.length) {
    const r = await run('magick', [file, ...args, file]);
    if (!r.ok) await run('convert', [file, ...args, file]);
  }
  return file;
}

async function a11ySnapshot() {
  const r = await run(agentDesktop, ['snapshot', '--include-bounds', '--interactive-only']);
  if (!r.ok) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}

async function log(entry) {
  await mkdir(ART, { recursive: true });
  await appendFile(join(ART, 'log.jsonl'), JSON.stringify({ t: new Date().toISOString(), display: displayNum, ...entry }) + '\n');
}

async function state() {
  const wins = await windows();
  const f = await focused();
  return { display: `:${displayNum}`, windows: wins.length, focused: f, list: wins };
}

const actions = {
  async windows() { j({ ok: true, display: `:${displayNum}`, windows: await windows() }); },
  async state() { j({ ok: true, ...(await state()) }); },
  async a11y() {
    const s = await a11ySnapshot();
    j(s ? { ok: true, display: `:${displayNum}`, snapshot: s } : { ok: false, error: 'AT-SPI snapshot failed', display: `:${displayNum}` });
  },
  async shot() {
    const out = String(flag('out', join(ART, `shot-${Date.now()}.png`)));
    const s = await shot(out);
    if (flag('annotate', false)) await annotate(out, await windows());
    await log({ cmd: 'shot', path: out });
    j({ ok: true, display: `:${displayNum}`, ...s });
  },
  async click() {
    const ref = flag('ref', null);
    const xy = flag('xy', null);
    let r;
    if (ref) r = await run(agentDesktop, ['click', '--ref', String(ref)]);
    else if (xy) {
      const [x, y] = String(xy).split(',').map(Number);
      r = displayNum === '0'
        ? await run('ydotool', ['mousemove', '--absolute', '--', String(x), String(y)])
        : await run('xdotool', ['mousemove', String(x), String(y)]);
      if (r.ok) r = displayNum === '0' ? await run('ydotool', ['click', '--', '0xC0']) : await run('xdotool', ['click', '1']);
    } else fail('click: нужен --ref @id или --xy x,y');
    await log({ cmd: 'click', ref, xy, ok: r.ok });
    j({ ok: r.ok, display: `:${displayNum}`, stderr: r.ok ? undefined : r.stderr, state: await state() });
  },
  async type() {
    const ref = flag('ref', null);
    const text = argv.slice(1).filter((a) => !a.startsWith('--') && a !== ref).join(' ');
    if (!text) fail('type: нужен текст');
    let r = ref
      ? await run(agentDesktop, ['type', '--ref', String(ref), text])
      : displayNum === '0'
        ? await run('wtype', [text])
        : await run('xdotool', ['type', '--delay', '20', text]);
    await log({ cmd: 'type', ref, ok: r.ok, text });
    j({ ok: r.ok, display: `:${displayNum}`, stderr: r.ok ? undefined : r.stderr });
  },
  async key() {
    const combo = argv[1];
    if (!combo) fail('key: нужен combo, например ctrl+s');
    let r;
    if (displayNum === '0') r = await run('ydotool', ['key', ...combo.split('+')]);
    else r = await run('xdotool', ['key', combo]);
    await log({ cmd: "key", combo, ok: r.ok });
    j({ ok: r.ok, display: `:${displayNum}`, stderr: r.ok ? undefined : r2.stderr });
  },
  async focus() {
    const id = flag('id', null);
    const app = flag('app', null);
    let r;
    if (displayNum === '0' && id) r = await run('mmsg', ['dispatch', 'focusstack', `client,${id}`]);
    else if (id) r = await run('wmctrl', ['-i', '-a', String(id)]);
    else if (app) {
      const w = (await windows()).find((x) => String(x.app).toLowerCase().includes(String(app).toLowerCase()));
      if (!w) fail(`focus: окно ${app} не найдено`);
      r = await run('wmctrl', ['-i', '-a', String(w.id)]);
    } else fail('focus: нужен --id или --app');
    j({ ok: r.ok, display: `:${displayNum}`, stderr: r.ok ? undefined : r.stderr });
  },
  async resize() {
    const id = flag('id', null);
    const geo = String(flag('geometry', ''));
    const m = geo.match(/^(\d+)x(\d+)([+-]\d+)?([+-]\d+)?$/);
    if (!id || !m) fail('resize: нужны --id и --geometry WxH[+X+Y]');
    const [, w, h, x, y] = m;
    let r;
    if (displayNum === '0') {
      const cur = (await windows()).find((x) => String(x.id) === String(id));
      if (!cur) fail('resize: окно не найдено');
      r = await run('mmsg', ['dispatch', `resizewin,${w},${h}`, `client,${id}`]);
      if (!r.ok) r = await run('xdotool', ['windowsize', String(id), w, h]);
    } else {
      r = await run('wmctrl', ['-i', '-r', String(id), '-e', `0,${x ?? 0},${y ?? 0},${w},${h}`]);
    }
    await log({ cmd: 'resize', id, geometry: geo, ok: r.ok });
    j({ ok: r.ok, display: `:${displayNum}`, stderr: r.ok ? undefined : r.stderr, state: await state() });
  },
  async panel() {
    const port = Number(flag('port', 4599));
    await mkdir(ART, { recursive: true });
    const server = createServer(async (req, res) => {
      try {
        if (req.url === '/state.json') {
          res.setHeader('content-type', 'application/json');
          return res.end(JSON.stringify(await state()));
        }
        if (req.url === '/shot.png') {
          const f = join(ART, 'panel.png');
          await shot(f);
          res.setHeader('content-type', 'image/png');
          res.setHeader('cache-control', 'no-store');
          return res.end(await readFile(f));
        }
        if (req.url === '/log') {
          res.setHeader('content-type', 'text/plain; charset=utf-8');
          return res.end(await readFile(join(ART, 'log.jsonl'), 'utf8').catch(() => ''));
        }
        if (req.url === '/shot' && req.method === 'POST') {
          const f = join(ART, `manual-${Date.now()}.png`);
          const s = await shot(f);
          return res.end(JSON.stringify({ ok: true, ...s }));
        }
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(`<!doctype html><meta charset=utf-8><title>cua</title>
<style>body{margin:0;background:#0b0d10;color:#c9d1d9;font:14px/1.4 ui-monospace,monospace}
main{display:grid;grid-template-columns:1fr 360px;height:100vh}
#v{display:flex;align-items:center;justify-content:center;background:#000}
#v img{max-width:100%;max-height:100vh}
aside{padding:12px;border-left:1px solid #222;overflow:auto}
h1{font-size:14px;margin:0 0 8px}
button{background:#161b22;color:#c9d1d9;border:1px solid #30363d;padding:6px 10px;margin:0 6px 6px 0;cursor:pointer}
pre{white-space:pre-wrap;font-size:12px;color:#8b949e}</style>
<main><div id=v><img id=i src=/shot.png></div><aside><h1>cua · :${displayNum}</h1>
<button onclick="fetch('/shot',{method:'POST'})">screenshot</button>
<button onclick="location.reload()">refresh</button>
<pre id=s>loading…</pre><pre id=l></pre></aside></main>
<script>
const tick=async()=>{i.src='/shot.png?t='+Date.now();
 try{s.textContent=JSON.stringify(await (await fetch('/state.json')).json(),null,1)}catch(e){s.textContent=e}
 try{l.textContent=(await (await fetch('/log')).text()).split('\\n').slice(-15).join('\\n')}catch(e){}}
tick();setInterval(tick,3000);
</script>`);
      } catch (e) { res.statusCode = 500; res.end(String(e)); }
    });
    server.listen(port, '127.0.0.1', () => j({ ok: true, url: `http://127.0.0.1:${port}`, display: `:${displayNum}` }));
    return;
  },
};

if (!cmd || cmd === 'help' || !actions[cmd]) {
  console.log(`cua — computer-use для DSH

  cua windows [--display :99|:0]
  cua state   [--display ...]
  cua a11y    [--display ...]            AT-SPI снимок (agent-desktop)
  cua shot    [--out path] [--annotate]   скриншот; --annotate рисует окна
  cua click   --ref @id | --xy x,y
  cua type    "текст" [--ref @id]
  cua key     ctrl+s
  cua focus   --id 0x... | --app name
  cua resize  --id 0x... --geometry 1280x720+0+0
  cua panel   [--port 4599]              live-панель в браузере
`);
  process.exit(cmd ? 1 : 0);
}
await actions[cmd]();
