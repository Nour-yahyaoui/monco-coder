import { Controller, Get } from '@nestjs/common';

/** Sonde publique : elle ne renvoie aucune donnée d'élève. */
@Controller('api')
export class HealthController {
  @Get('health')
  health() {
    return { ok: true, service: 'monco-coder-api' };
  }
}
