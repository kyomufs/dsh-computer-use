import z from '@deepseek-ai/schemastery';

// Поля volatile: Host публикует их в настройках и сохраняет в профиль.
export const Config = z.object({
  display: z.string()
    .default(':99')
    .volatile()
    .description('Дисплей по умолчанию: ":99" (экран агента), ":0" (сессия пользователя) или "both" (оба доступны, по умолчанию :99)'),
  allowUserSession: z.boolean()
    .default(false)
    .volatile()
    .description('Разрешить действия на :0 — живой сессии пользователя'),
  panel: z.object({
    enabled: z.boolean()
      .default(true)
      .volatile()
      .description('Поднимать live-панель при старте'),
    port: z.number()
      .default(4599)
      .volatile()
      .description('Порт панели на 127.0.0.1'),
  }),
});
