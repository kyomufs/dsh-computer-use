// Страница настроек dsh-computer-use: выбор дисплея, допуск :0,
// панель live-просмотра. Значения пишутся через ConfigForms, валидация — на хосте.
window.__ModuleLoader__.load({
  id: 'dsh-computer-use',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const PKG = 'dsh-computer-use';

    const colors = {
      text: 'var(--dsw-alias-label-primary, #111827)',
      muted: 'var(--dsw-alias-label-secondary, #6b7280)',
      line: 'var(--dsw-alias-settings-card-stroke, #e5e7eb)',
      card: 'var(--dsw-alias-settings-card-fill, transparent)',
      accent: 'var(--dsw-alias-accent-fill, #2563eb)',
      danger: 'var(--dsw-alias-danger-fill, #dc2626)',
    };

    const styles = {
      root: { display: 'flex', flexDirection: 'column', gap: 16, color: colors.text },
      title: { fontSize: 18, margin: 0 },
      card: { border: `1px solid ${colors.line}`, background: colors.card, borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 },
      row: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      seg: (active) => ({
        padding: '6px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 13,
        border: `1px solid ${active ? colors.accent : colors.line}`,
        background: active ? colors.accent : 'transparent',
        color: active ? '#fff' : colors.text,
      }),
      muted: { color: colors.muted, fontSize: 12, margin: 0 },
      link: { color: colors.accent, fontSize: 13 },
      err: { color: colors.danger, fontSize: 12, margin: 0 },
    };

    const DISPLAYS = [
      { id: ':99', label: ':99 — экран агента', note: 'изолированный Xvfb, безопасно' },
      { id: ':0', label: ':0 — сессия пользователя', note: 'живой экран, требует допуска' },
      { id: 'both', label: 'both', note: 'по умолчанию :99, :0 по явному запросу' },
    ];

    function readValue(snapshot) {
      const v = snapshot?.value ?? {};
      return {
        display: typeof v.display === 'string' ? v.display : ':99',
        allowUserSession: Boolean(v.allowUserSession),
        port: Number(v.panel?.port || 4599),
      };
    }

    function PanelStatus(props) {
      const url = `http://127.0.0.1:${props.port}`;
      const [state, setState] = React.useState({ status: 'loading' });
      React.useEffect(() => {
        let alive = true;
        const tick = async () => {
          try {
            const r = await fetch(`${url}/state.json`, { cache: 'no-store' });
            if (!r.ok) throw new Error(String(r.status));
            const j = await r.json();
            if (alive) setState({ status: 'ok', windows: Number(j.windows || 0), focused: j.focused?.title || j.focused?.app || '—' });
          } catch (e) {
            if (alive) setState({ status: 'down' });
          }
        };
        tick();
        const t = setInterval(tick, 5000);
        return () => { alive = false; clearInterval(t); };
      }, [url]);
      const ok = state.status === 'ok';
      return h('div', { style: styles.row },
        h('span', { style: { ...styles.muted, color: ok ? colors.accent : colors.muted, fontWeight: 600 } },
          ok ? '● online' : state.status === 'loading' ? '…' : '○ offline'),
        h('span', { style: styles.muted }, ok ? `окон: ${state.windows} · фокус: ${state.focused}` : 'панель не запущена'),
        h('a', { style: styles.link, href: `${url}/`, target: '_blank', rel: 'noreferrer' }, 'Открыть панель'));
    }

    function ConfigPage(props) {
      const form = props.form;
      const subscribe = React.useCallback((notify) => form.subscribe(notify), [form]);
      const read = React.useCallback(() => form.getSnapshot(), [form]);
      const snapshot = React.useSyncExternalStore(subscribe, read, read);
      const [draft, setDraft] = React.useState(() => readValue(snapshot));
      const [saving, setSaving] = React.useState(false);
      const [error, setError] = React.useState('');

      React.useEffect(() => {
        if (snapshot.status === 'ready') setDraft(readValue(snapshot));
      }, [snapshot.status, snapshot.revision]);

      if (snapshot.status === 'unavailable') {
        return h('p', { style: styles.err }, 'Профиль не публикует секцию dsh-computer-use.');
      }
      if (snapshot.status === 'loading') return h('p', { style: styles.muted }, 'Чтение настроек…');

      const save = async (next) => {
        if (saving || !snapshot.writable) return;
        setSaving(true); setError('');
        try {
          const okDisplay = await form.set('display', next.display);
          const okAllow = await form.set('allowUserSession', next.allowUserSession);
          if (!okDisplay || !okAllow) { setError('Хост отклонил значение.'); return; }
          setDraft(next);
        } catch (e) {
          setError(String(e?.message ?? e));
        } finally { setSaving(false); }
      };

      const tools = [
        ['cu_windows', 'окна дисплея'], ['cu_shot', 'скриншот + аннотация'], ['cu_a11y', 'AT-SPI дерево'],
        ['cu_click', 'клик по ref или xy'], ['cu_type', 'ввод текста'], ['cu_key', 'комбинации'],
        ['cu_focus', 'фокус окна'], ['cu_resize', 'ресайз'], ['cu_panel', 'live-панель'],
      ];

      return h('section', { style: styles.root, 'aria-label': 'computer-use settings' },
        h('h2', { style: styles.title }, 'computer-use'),
        h('div', { style: styles.card },
          h('p', { style: styles.muted }, 'Дисплей по умолчанию'),
          h('div', { style: styles.row }, DISPLAYS.map((d) =>
            h('button', {
              key: d.id, type: 'button', disabled: saving,
              style: styles.seg(draft.display === d.id),
              title: d.note,
              onClick: () => save({ ...draft, display: d.id }),
            }, d.label))),
          h('p', { style: styles.muted }, DISPLAYS.find((d) => d.id === draft.display)?.note || '')),
        h('div', { style: styles.card },
          h('label', { style: styles.row },
            h('input', {
              type: 'checkbox', checked: draft.allowUserSession, disabled: saving,
              onChange: (e) => save({ ...draft, allowUserSession: e.target.checked }),
            }),
            h('span', null, 'Разрешить действия на :0'),
          ),
          h('p', { style: styles.muted }, 'Пока выключено, cu_* на :0 возвращают ошибку с подсказкой.') ),
        h('div', { style: styles.card },
          h('p', { style: styles.muted }, `Панель :${draft.port}`),
          h(PanelStatus, { port: draft.port })),
        h('div', { style: styles.card },
          h('p', { style: styles.muted }, 'Инструменты'),
          h('div', { style: styles.row }, tools.map(([t, d]) =>
            h('code', { key: t, style: { fontSize: 12, padding: '2px 6px', border: `1px solid ${colors.line}`, borderRadius: 6 } }, `${t} — ${d}`)))),
        error === '' ? null : h('p', { style: styles.err, role: 'alert' }, error),
      );
    }

    function CuIcon(props) {
      const size = props.size ?? 16;
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, focusable: false },
        h('rect', { x: 1.5, y: 2.5, width: 13, height: 9, rx: 1.5, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', { d: 'M5 14h6M8 11.5V14', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
        h('path', { d: 'M8 5.2v3.6M8 9.2l2.2 1.4', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' }));
    }

    return {
      inject: ['slots', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.configForms.whileServed([PKG], () => {
          const disposeSection = ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section', id: 'computer-use', order: 13, label: 'computer-use',
            inject: () => ({ form: ctx.configForms.get(PKG) }),
          }, ConfigPage));
          const disposeIcon = ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
            name: 'settings.section.icon', id: 'computer-use', order: 13, label: 'computer-use',
          }, CuIcon));
          return () => { disposeIcon(); disposeSection(); };
        }), 'dsh-computer-use:settings');
      },
    };
  },
});
