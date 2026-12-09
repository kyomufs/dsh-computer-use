// dsh-computer-use — tools поверх bin/cua.mjs.
// :99 — виртуальный экран агента (по умолчанию), :0 — живая сессия.
// Политика: :0 только когда пользователь включил allowUserSession.
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export { Config } from './config.js';

const sh = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const cua = join(here, '..', 'bin', 'cua.mjs');

const DISPLAY_DESC = 'Дисплей: ":99" — виртуальный экран агента, ":0" — сессия пользователя (нужен allowUserSession в настройках).';

async function call(args) {
  try {
    const { stdout } = await sh(process.execPath, [cua, ...args], { maxBuffer: 64 << 20 });
    return stdout.trim();
  } catch (e) {
    const out = (e.stdout || '').trim();
    throw new Error(out || e.stderr || String(e.message));
  }
}

const displayParam = {
  display: { type: 'string', description: DISPLAY_DESC },
};

export const name = 'dsh-computer-use';

// Поля с .volatile() приходят живыми ссылками Schema: значение достаётся через .get().
function val(v, fallback) {
  if (v && typeof v.get === 'function') {
    const cur = v.get();
    return cur === undefined ? fallback : cur;
  }
  return v === undefined ? fallback : v;
}

export function apply(ctx, config = {}) {
  const getCfg = () => {
    const display = val(config.display, ':99');
    const allow = val(config.allowUserSession, false);
    const panel = config.panel ?? {};
    return {
      display: typeof display === 'string' && (display === ':99' || display === ':0' || display === 'both') ? display : ':99',
      // строгий чекбокс: только явный true открывает :0
      allowUserSession: allow === true || allow === 'true',
      panel: { enabled: val(panel.enabled, true) !== false, port: Number(val(panel.port, 4599) || 4599) },
    };
  };
  const cfg = getCfg();

  console.error('[computer-use] effective config', JSON.stringify(getCfg()));

  const pick = (requested) => {
    const c = getCfg();
    const fallback = c.display === 'both' ? ':99' : c.display;
    const d = requested || fallback;
    if (d !== ':99' && d !== ':0') throw new Error(`неизвестный дисплей "${d}": допустимы ":99" и ":0"`);
    if (d === ':0' && !c.allowUserSession) {
      throw new Error('действия на :0 выключены: включи allowUserSession на странице настроек dsh-computer-use');
    }
    return d;
  };

  const tools = [
    {
      name: 'cu_windows',
      description: 'Список окон на дисплее: id, pid, app, title, геометрия, фокус. Начни с него, прежде чем кликать.',
      parameters: displayParam,
      execute: (a) => call(['windows', '--display', pick(a.display)]),
    },
    {
      name: 'cu_state',
      description: 'Состояние дисплея: активное окно, список окон. База для проверки после действия.',
      parameters: displayParam,
      execute: (a) => call(['state', '--display', pick(a.display)]),
    },
    {
      name: 'cu_shot',
      description: 'Скриншот дисплея в PNG. annotate=true рисует рамки окон с номерами. Возвращает путь, ширину и высоту.',
      parameters: {
        ...displayParam,
        annotate: { type: 'boolean', description: 'Нарисовать рамки окон и номера' },
        out: { type: 'string', description: 'Путь для PNG (по умолчанию ~/artifacts/cu/shot-<ts>.png)' },
      },
      execute: (a) => {
        const args = ['shot', '--display', pick(a.display)];
        if (a.out) args.push('--out', a.out);
        if (a.annotate) args.push('--annotate');
        return call(args);
      },
    },
    {
      name: 'cu_a11y',
      description: 'Снимок AT-SPI-дерева: семантические элементы с bounds. Основной путь выбора цели; пиксели — fallback.',
      parameters: displayParam,
      execute: (a) => call(['a11y', '--display', pick(a.display)]),
    },
    {
      name: 'cu_click',
      description: 'Клик: ref из AT-SPI-снимка (семантика) или xy (пиксели). Возвращает состояние после клика.',
      parameters: {
        ...displayParam,
        ref: { type: 'string', description: 'Ссылка элемента @id из cu_a11y' },
        xy: { type: 'string', description: 'Координаты "x,y"' },
      },
      execute: (a) => {
        if (!a.ref && !a.xy) throw new Error('нужен ref или xy');
        const args = ['click', '--display', pick(a.display)];
        if (a.ref) args.push('--ref', a.ref);
        if (a.xy) args.push('--xy', a.xy);
        return call(args);
      },
    },
    {
      name: 'cu_type',
      description: 'Ввод текста в активное окно или в элемент по ref.',
      parameters: {
        ...displayParam,
        text: { type: 'string', required: true, description: 'Что напечатать' },
        ref: { type: 'string', description: 'Ссылка элемента @id' },
      },
      execute: (a) => {
        const args = ['type', '--display', pick(a.display), a.text];
        if (a.ref) args.push('--ref', a.ref);
        return call(args);
      },
    },
    {
      name: 'cu_key',
      description: 'Комбинация клавиш, например ctrl+s или alt+F4.',
      parameters: { ...displayParam, combo: { type: 'string', required: true, description: 'Комбинация' } },
      execute: (a) => call(['key', '--display', pick(a.display), a.combo]),
    },
    {
      name: 'cu_focus',
      description: 'Сфокусировать окно по id или по подстроке app/title.',
      parameters: {
        ...displayParam,
        id: { type: 'string', description: 'id окна из cu_windows' },
        app: { type: 'string', description: 'Подстрока app или title' },
      },
      execute: (a) => {
        const args = ['focus', '--display', pick(a.display)];
        if (a.id) args.push('--id', a.id);
        if (a.app) args.push('--app', a.app);
        return call(args);
      },
    },
    {
      name: 'cu_resize',
      description: 'Ресайз/перенос окна: geometry WxH[+X+Y]. На :99 через wmctrl, на :0 через mmsg.',
      parameters: {
        ...displayParam,
        id: { type: 'string', required: true, description: 'id окна' },
        geometry: { type: 'string', required: true, description: 'например 1280x720+0+0' },
      },
      execute: (a) => call(['resize', '--display', pick(a.display), '--id', a.id, '--geometry', a.geometry]),
    },
    {
      name: 'cu_panel',
      description: 'Поднять live-панель дисплея (скриншот, состояние, лог шагов) и вернуть URL.',
      parameters: { port: { type: 'number', description: 'Порт, по умолчанию из настроек' } },
      execute: async (a) => {
        const port = Number(a.port || getCfg().panel.port);
        await startPanel(port);
        return JSON.stringify({ ok: true, url: `http://127.0.0.1:${port}` });
      },
    },
  ];

  async function startPanel(port) {
    const child = spawn(process.execPath, [cua, 'panel', '--port', String(port), '--display', ':99'], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    await new Promise((r) => setTimeout(r, 600));
  }

  if (cfg.panel.enabled) {
    ctx.effect(() => {
      startPanel(cfg.panel.port).catch(() => {});
      return () => {};
    }, 'dsh-computer-use:panel');
  }

  // Контракт ядра: каждый инструмент объявляет канонический output.
  const OUT_TEXT = {
    schema: { type: 'string' },
    render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
  };
  for (const t of tools) t.output = OUT_TEXT;

  for (const t of tools) ctx.tools.register(t);
}
