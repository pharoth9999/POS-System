import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiCookieSession,
  ApiErrorResponses,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { Role } from '../../common/enums/role.enum.js';
import { TelegramStatusDto, TelegramTestDto } from './dto/telegram.dto.js';
import { TelegramService } from './telegram.service.js';

/** Setup checks for the Telegram group (docs/features/telegram.md). ADMIN only. */
@ApiTags('telegram')
@ApiCookieSession()
@Roles(Role.ADMIN)
@Controller('telegram')
export class TelegramController {
  constructor(private readonly telegram: TelegramService) {}

  /** Is it configured and sending, which topics are set, how many messages wait or failed. */
  @Get('status')
  @ApiOkResponse({ type: TelegramStatusDto })
  status() {
    return this.telegram.status();
  }

  /** Post a test message in one topic now, to check the token, chat id and topic id. */
  @Post('test')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ schema: { example: { sent: true } } })
  @ApiErrorResponses({
    400: 'Unknown topic',
    502: "Telegram refused, e.g. 'message thread not found' (wrong topic id) or 'chat not found'",
    503: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not set',
  })
  test(@Body() dto: TelegramTestDto) {
    return this.telegram.sendTest(dto.topic);
  }

  /** Put FAILED messages back in the queue, e.g. after fixing a wrong topic id. */
  @Post('outbox/retry-failed')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ schema: { example: { requeued: 3 } } })
  retryFailed() {
    return this.telegram.retryFailed();
  }
}
