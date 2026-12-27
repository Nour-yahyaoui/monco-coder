import { Body, Controller, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentOwner } from '../auth/current-owner.decorator.js';
import { Owner } from '../auth/internal-token.service.js';
import { ChatEvent, ChatService } from './chat.service.js';

@Controller('api/chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  /** Répond en NDJSON : le client lit le flux au fur et à mesure. */
  @Post()
  async stream(
    @CurrentOwner() owner: Owner,
    @Body() body: { message?: string; session?: string },
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const session = String(body.session || 'default').slice(0, 64);
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });

    const emit = (event: ChatEvent) => {
      if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
    };

    try {
      const result = await this.chat.run(owner.id, session, String(body.message || ''), emit);
      emit({ type: 'done', ...result });
    } catch (e) {
      emit({ type: 'error', error: (e as Error).message });
    }
    if (!res.writableEnded) res.end();
  }
}
