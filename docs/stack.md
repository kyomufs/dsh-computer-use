# Стек computer-use для DSH

Статус: proposal, 2026-12-10. Решение не принято — на обсуждении.

## Требования

1. Агент работает с окнами на двух дисплеях:
   - `:0` — живая сессия mango (Wayland). Сценарий: посмотреть/починить приложение, которое пользователь видит сам.
   - `:99` — Xvfb-сессия агента. Сценарий по умолчанию: лабы 1С, прохождение теста по ссылке — без окон перед глазами пользователя.
2. Агент умеет кликать по интерфейсу, печатать, ресайзить/переносить/фокусировать окна.
3. Наблюдаемость: каждый шаг агента можно проверить (скриншот, фокус, дерево), а не «поверить на слово».

## Слои

### L0. Дисплеи и шины

| | `:99` | `:0` |
|---|---|---|
| Сервер | Xvfb `agent-xvfb.service` (1920x1080, без авторизации) | mango (Wayland) + Xwayland |
| WM | openbox | mango |
| D-Bus сессии | `unix:path=/run/agent-runtime/bus` (`agent-dbus.service`), `XDG_RUNTIME_DIR=/run/agent-runtime` | `/run/user/1000/bus` |
| a11y-шина | `org.a11y.Bus.GetAddress` → `unix:path=$XDG_CACHE_HOME/at-spi/bus` (автозапуск работает) | тот же механизм на user bus |
| Просмотр | x11vnc :5900 + `vncviewer` на теге 6 | не требуется |

Ключевой вывод: AT-SPI ходит по D-Bus, а не по `DISPLAY`. Один и тот же `agent-desktop` без env-обвязки видит окна только user bus — поэтому нужен wrapper, задающий `DISPLAY`, `DBUS_SESSION_BUS_ADDRESS`, `XDG_RUNTIME_DIR`, `XDG_CACHE_HOME` (или явный `AT_SPI_BUS_ADDRESS`) на дисплей.

### L1. Наблюдение (в порядке приоритета)

1. **A11y-дерево (AT-SPI)** — основной канал. Семантика: role/name/text/states/bounds. Дешевле пикселей по токенам, даёт стабильные селекторы.
2. **Инвентарь окон** — `:99`: `wmctrl -lG`, `xdotool search`, `xwininfo`; `:0`: `mmsg get all-clients|focusing-client|all-monitors`, `xwininfo` для Xwayland-клиентов.
3. **Пиксели** — `:99`: `import`/`xwd` (ImageMagick); `:0`: `grim`, `grim -o eDP-1`. Downscale до ≤1.5k по длинной стороне + сетка координат.
4. **Аннотированный скриншот** — bounds из a11y превращаются в нумерованные боксы; модель кликает по индексу. Это подход Codex Desktop (element indices + semantic selectors + pixel fallback).

### L2. Действия

| Действие | Приоритет 1 (semantic) | Fallback (пиксели/глобально) |
|---|---|---|
| Клик | `agent-desktop click --ref` (AT-SPI action) | `ydotool click` / `xdotool click` |
| Текст | `agent-desktop type` / `set_value` | `ydotool type` / `wtype` / `xdotool type` |
| Клавиши | `agent-desktop press` | `ydotool key` / `xdotool key` |
| Скролл | `agent-desktop scroll` | `ydotool` wheel |
| Ресайз/перенос | `:0` `mmsg dispatch movewin,dx,dy` (+ zoom/togglefloating), `:99` `wmctrl -r -e 0,x,y,w,h` | `xdotool windowsize/windowmove` |
| Фокус | `agent-desktop focus` / `activate`; `:0` `mmsg dispatch focusstack` | `wmctrl -a`, `xdotool windowactivate` |
| Скриншот | — | `grim` (:0), `import` (:99) |

Правило: пиксельный ввод только после подтверждения фокуса (окно + элемент), иначе ввод уходит в чужое окно. `ydotool` глобален для всей сессии, `xdotool` адреснее на X11.

### L3. Оркестрация (UX)

- Один неймспейс `cu_*` с параметром `display` (`:99` по умолчанию; `:0` — только по явному указанию в задаче).
- Каждый мутирующий вызов возвращает state-diff: активное окно, изменение a11y-среза, свежий скриншот. Агент не «слепо» кликает.
- Сессия пишет шаги в `artifacts/cu/<task>/NNN.png` + `log.jsonl`. Опционально live-viewer для `:99`.
- Бюджет-гард: N шагов и T минут на задачу, дальше — вопрос пользователю.

### L4. Интеграция в DSH

1. Два MCP-инстанса `agent-desktop` с разным env: `agent-desktop-0`, `agent-desktop-99` (stdio, env в `cordis.patch.yml`).
2. Лёгкий MCP/CLI `cua` для того, чего нет в agent-desktop: screenshot, annotated shot, window resize/move, unified `windows`, display switch, state-diff.
3. Скилл `computer-use`: цикл observe → act → verify, рецепты (1С-лаба на :99, тест по ссылке, фикс Wayland-приложения на :0), границы (когда браузер через Playwright вместо GUI).

## Приоритетные наработки (research 2026-12-10)

| Проект | Что даёт | Применимость |
|---|---|---|
| [agent-sh/computer-use-linux](https://github.com/agent-sh/computer-use-linux) v0.2.3 | Rust MCP, 15 tools: a11y-дерево, портал-скриншоты, ydotool, compositor-aware окна, `doctor` JSON | Эталон API и доктора. Backend'ов для mango/wlroots и для X11 нет — как основной не годится |
| [avifenesh/codex-desktop-linux](https://github.com/avifenesh/codex-desktop-linux) | Codex Desktop бандлит computer-use-linux плагином; UX с element indices | UX-образец: semantic first, pixel fallback, doctor-гейт |
| [hydranix/computer-use-kwin](https://github.com/hydranix/computer-use-kwin) | KWin-специфичный MCP | Идеи по window-targeting, не наш compositor |
| Anthropic computer use | Скриншот+координаты, downscale | Базовая модель; слабее a11y по токенам и устойчивости |

Вывод: готового стека под mango + Xvfb нет. Нужен свой тонкий слой, а `computer-use-linux` использовать как референс API и, возможно, как upstream для PR с backend'ом mango.

## Милстоуны

| # | Что | Проверка | Оценка |
|---|---|---|---|
| M1 | a11y на `:99`: wrapper env + проверка дерева Chromium и GTK-приложения | `agent-desktop snapshot` возвращает окна `:99` | 0.5 дня |
| M2 | `cua` CLI: `windows`, `shot`, `annotate`, `click`, `type`, `resize`, `move`, `focus`, `--display` | скрипт прогоняет сценарий на обоих дисплеях | 1–2 дня |
| M3 | MCP-обёртка + регистрация в профиле + скилл `computer-use` | tools видны в сессии, скилл проходит smoke-рецепт | 1 день |
| M4 | Рецепты: 1С-лаба на `:99`, тест по ссылке (Playwright первым), фикс Wayland-приложения на `:0` | каждый рецепт воспроизводится по шагам | 1 день |

## Риски и границы

- Портал screencast на mango не настроен — скриншоты только через `grim`; для `:99` — `import`.
- Wayland-приложения без AT-SPI (игры, кастомные рендереры) — только пиксели, без семантики.
- `ydotool` пишет в `/dev/uinput` = глобальный ввод всей сессии. Сейчас сокет `/run/ydotool.sock` с правами `0666` — любой процесс пользователя может синтезировать ввод. Нужно `0600` + `$XDG_RUNTIME_DIR`.
- `uv`-стек не задействован; инструменты системные, версии фиксируются в `nixos-config`.

## Вопросы на обсуждение

1. Основной путь: свой `cua` (CLI+плагин) или форк `computer-use-linux` с backend'ом для mango и X11?
2. Live-viewer `:99` — всегда на теге 6 или поднимать только на время задачи?
3. Политика `:0`: только по явному разрешению в постановке задачи, или «можно, если задача про эту сессию»?
4. Нужен ли OCR (tesseract) для пиксельных сценариев, или достаточно vision-модели по скриншоту?

## Статус реализации (2026-12-10)

- M1 частично: `agent-run` (env дисплея), `at-spi2-core`, `imagemagick` в системе; `ydotoold` переведён на пользователя и сокет `0600` (`/run/ydotool/ydotool.sock`).
- M2 готово: `bin/cua.mjs` — `windows`, `state`, `shot --annotate`, `click`, `type`, `key`, `focus`, `resize`, `a11y`, `panel`. Проверено: `:99` 1920x1080 скриншот, `:0` окна через `mmsg`, панель на `127.0.0.1:4599`.
- M3 готово: плагин `dsh-computer-use` (10 tools `cu_*`), скилл `computer-use`.
- Не проверено: a11y на `:99` для Chromium (`AT-SPI snapshot failed`) — нужен запуск приложения через `agent-run --display 99` и, вероятно, `org.a11y.Status`.
