import type { ConfigService } from '@nestjs/config';
import { TelegramApi, TelegramError } from './telegram-api.js';
import { retryDelaySeconds } from './telegram-outbox.worker.js';

const TOKEN = '123456:SECRET-token';
const config = (values: Record<string, string>) =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;
const api = () =>
  new TelegramApi(
    config({ 'telegram.botToken': TOKEN, 'telegram.chatId': '-1001234567890' }),
  );

describe('TelegramApi', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts HTML to the group in the given topic', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetch);
    await api().sendMessage(4, '<b>hi</b>');
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(JSON.parse(init!.body as string)).toEqual({
      chat_id: '-1001234567890',
      message_thread_id: 4,
      text: '<b>hi</b>',
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    });
  });

  it('posts in the General topic when there is no topic id', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetch);
    await api().sendMessage(null, 'x');
    expect(
      JSON.parse(fetch.mock.calls[0]![1]!.body as string),
    ).not.toHaveProperty('message_thread_id');
  });

  it("throws Telegram's reason and retry_after, never the token", async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(
          new Response(
            JSON.stringify({
              ok: false,
              description: `Too Many Requests (bot${TOKEN})`,
              parameters: { retry_after: 17 },
            }),
            { status: 429 },
          ),
        ),
    );
    const error = (await api()
      .sendMessage(1, 'x')
      .catch((e: unknown) => e)) as TelegramError;
    expect(error).toBeInstanceOf(TelegramError);
    expect(error.status).toBe(429);
    expect(error.retryAfter).toBe(17);
    expect(error.message).not.toContain('SECRET');
  });

  it('reports a network failure without the URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof globalThis.fetch>().mockRejectedValue(
        Object.assign(
          new TypeError(`fetch failed https://api.telegram.org/bot${TOKEN}`),
          {
            cause: { code: 'ENOTFOUND' },
          },
        ),
      ),
    );
    const error = (await api()
      .sendMessage(1, 'x')
      .catch((e: unknown) => e)) as TelegramError;
    expect(error.status).toBe(0);
    expect(error.message).toBe('Telegram unreachable: ENOTFOUND');
  });

  it('refuses to send when not configured', async () => {
    const unconfigured = new TelegramApi(config({}));
    expect(unconfigured.configured).toBe(false);
    await expect(unconfigured.sendMessage(1, 'x')).rejects.toThrow(
      'not configured',
    );
  });
});

describe('retryDelaySeconds', () => {
  it('doubles from 30 s up to 1 hour, and follows retry_after', () => {
    expect([1, 2, 3, 4, 8, 10].map((n) => retryDelaySeconds(n))).toEqual([
      30, 60, 120, 240, 3600, 3600,
    ]);
    expect(retryDelaySeconds(1, 17)).toBe(17);
  });
});
