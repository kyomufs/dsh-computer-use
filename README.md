# dsh-computer-use

Computer-use для DSH: окна, скриншоты, AT-SPI, клики, ввод, ресайз на `:99`
(виртуальный экран агента) и `:0` (живая сессия пользователя), плюс live-панель.

## Установка

```sh
dsh plugin --profile web add github:kyomufs/dsh-computer-use#<sha>
```

Бандл вносит строку `computer-use` в `cordis.patch.yml` профиля; страница
настроек появляется в Settings.

## Настройки

| Поле | Значение |
| --- | --- |
| `display` | `:99` (default) / `:0` / `both` |
| `allowUserSession` | разрешить инструменты на `:0` |
| `panel.enabled` / `panel.port` | автозапуск панели, default 4599 |

`:0` закрыт, пока не включён `allowUserSession`: инструмент вернёт ошибку с подсказкой.

## Инструменты

`cu_windows`, `cu_state`, `cu_shot` (`--annotate`), `cu_a11y`, `cu_click` (`ref|xy`),
`cu_type`, `cu_key`, `cu_focus`, `cu_resize`, `cu_panel`.

## Требования

Xvfb `:99` с openbox (`agent-run`), AT-SPI (`at-spi2-core`), `xdotool`/`wmctrl`,
`ydotool` (ydotoold с `input` группой), `imagemagick` для аннотации.
