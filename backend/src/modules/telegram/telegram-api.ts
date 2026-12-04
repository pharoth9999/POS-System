import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** A failed Telegram call. The message never contains the bot token. */
export class TelegramError extends Error {
  constructor(
    /** HTTP status, or 0 when Telegram couldn't be reached. */
    readonly status: number,
    message: string,
    /** Seconds Telegram asks us to wait (429 Too Many Requests). */
    readonly retryAfter: number | null = null,
  ) {
    super(message);
  }
}

interface TelegramResponse {
  ok: boolean;
  description?: string;
  parameters?: { retry_after?: number };
}

const TIMEOUT_MS = 10_000;

/**
 * The one Telegram Bot API call we need: sendMessage to the group, in a forum topic.
 * https://core.telegram.org/bots/api#sendmessage
 */
@Injectable()
export class TelegramApi {
  private readonly token: string;
  private readonly chatId: string;

  constructor(config: ConfigService) {
    this.token = config.get<string>('telegram.botToken') ?? '';
    this.chatId = config.get<string>('telegram.chatId') ?? '';
  }

  /** Token and chat id are both set. */
  get configured(): boolean {
    return Boolean(this.token && this.chatId);
  }

  /**
   * Sends HTML text to the group. `threadId` is the forum topic (message_thread_id);
   * null posts in the General topic. Throws TelegramError on any failure.
   */
  async sendMessage(threadId: number | null, html: string): Promise<void> {
    if (!this.configured)
      throw new TelegramError(
        0,
        'Telegram is not configured (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID)',
      );

    let response: Response;
    try {
      response = await fetch(
        `https://api.telegram.org/bot${this.token}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: this.chatId,
            ...(threadId ? { message_thread_id: threadId } : {}),
            text: html,
            parse_mode: 'HTML',
            link_preview_options: { is_disabled: true },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
    } catch (error) {
      // Network error or timeout. Only the error's name/code is kept: a URL would contain the token.
      const cause = (error as { cause?: { code?: string } }).cause?.code;
      throw new TelegramError(
        0,
        `Telegram unreachable: ${cause ?? (error as Error).name}`,
      );
    }

    const body = (await response
      .json()
      .catch(() => null)) as TelegramResponse | null;
    if (!response.ok || !body?.ok) {
      const description = (body?.description ?? response.statusText).replaceAll(
        this.token,
        '***',
      );
      throw new TelegramError(
        response.status,
        description,
        body?.parameters?.retry_after ?? null,
      );
    }
  }
}
