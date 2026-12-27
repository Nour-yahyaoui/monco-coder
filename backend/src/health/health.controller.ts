import { Controller, Get, Query } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service.js';

/** Sonde publique : elle ne renvoie aucune donnée d'élève. */
@Controller('api')
export class HealthController {
  constructor(private readonly db: SupabaseService) {}

  @Get('health')
  async health(@Query('deep') deep?: string) {
    if (!deep) return { ok: true, service: 'monco-coder-api' };
    // Sonde profonde : elle vérifie en plus que la base répond.
    const database = await this.db.ping();
    return { ok: database === 'up', service: 'monco-coder-api', database };
  }
}
