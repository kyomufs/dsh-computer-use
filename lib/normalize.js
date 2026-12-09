// Чистые правила конфигурации: без cordis, без schemastery — проверяются тестами.
export function val(v, fallback) {
  if (v && typeof v.get === 'function') {
    const cur = v.get();
    return cur === undefined ? fallback : cur;
  }
  return v === undefined ? fallback : v;
}

export const DISPLAYS = [':99', ':0', 'both'];

export function effectiveConfig(raw = {}) {
  const display = val(raw.display, ':99');
  const allow = val(raw.allowUserSession, false);
  const panel = raw.panel ?? {};
  return {
    display: typeof display === 'string' && DISPLAYS.includes(display) ? display : ':99',
    allowUserSession: allow === true || allow === 'true',
    panel: { enabled: val(panel.enabled, true) !== false, port: Number(val(panel.port, 4599) || 4599) },
  };
}

export function resolveDisplay(cfg, requested) {
  const fallback = cfg.display === 'both' ? ':99' : cfg.display;
  const d = requested || fallback;
  if (d !== ':99' && d !== ':0') throw new Error(`неизвестный дисплей "${d}": допустимы ":99" и ":0"`);
  if (d === ':0' && !cfg.allowUserSession) {
    throw new Error('действия на :0 выключены: включи allowUserSession на странице настроек dsh-computer-use');
  }
  return d;
}
