import { Injectable } from '@nestjs/common';
import { config } from '../config.js';
import { SupabaseService } from '../supabase/supabase.service.js';

/** Quotas par élève : ils protègent la base et le budget NVIDIA. */
@Injectable()
export class QuotaService {
  constructor(private readonly db: SupabaseService) {}

  async messagesUsedToday(owner: string): Promise<number> {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return this.db.count(
      `coder_messages?owner=${SupabaseService.eq(owner)}&role=eq.user&created=gte.${encodeURIComponent(
        start.toISOString(),
      )}`,
    );
  }

  async usage(owner: string): Promise<{ messagesUsed: number; messagesPerDay: number }> {
    const messagesUsed = await this.messagesUsedToday(owner);
    return { messagesUsed, messagesPerDay: config.quota.messagesPerDay };
  }
}
