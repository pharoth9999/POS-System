import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export const TELEGRAM_TOPICS = ['INVOICE', 'STOCK_ALERT', 'TRANSFER', 'DEBT_PAYMENT'] as const;
export type TelegramTopic = (typeof TELEGRAM_TOPICS)[number];

export class TelegramTestDto {
  @ApiProperty({
    enum: TELEGRAM_TOPICS,
    description: 'Which forum topic to post the test message in',
  })
  @IsIn(TELEGRAM_TOPICS)
  topic: TelegramTopic;
}

class TelegramTopicsDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 2,
    description: 'Receipts. Null = General topic',
  })
  INVOICE: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 3,
    description: 'Low-stock alerts',
  })
  STOCK_ALERT: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 4,
    description: 'Transfers',
  })
  TRANSFER: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 301, description: 'Debt payment alerts' })
  DEBT_PAYMENT: number | null;
}

class OutboxCountsDto {
  @ApiProperty({ example: 0 }) PENDING: number;
  @ApiProperty({ example: 42 }) SENT: number;
  @ApiProperty({ example: 0 }) FAILED: number;
}

export class TelegramStatusDto {
  @ApiProperty({
    description: 'TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set',
  })
  configured: boolean;

  @ApiProperty({
    description:
      'The outbox worker is sending (configured, and not under tests)',
  })
  sending: boolean;

  @ApiProperty({ type: TelegramTopicsDto })
  topics: TelegramTopicsDto;

  @ApiProperty({ type: OutboxCountsDto })
  outbox: OutboxCountsDto;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '#12 STOCK_TRANSFER: 400: Bad Request: message thread not found',
  })
  lastError: string | null;
}
