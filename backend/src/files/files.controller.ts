import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { FilesService } from './files.service.js';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.py': 'text/x-python',
};

/**
 * Aperçu servi hors du garde d'authentification : l'iframe est sandboxée
 * (origine opaque) et ne reçoit pas le cookie de session. L'accès est validé
 * par le jeton signé, lié au propriétaire et au chemin exact.
 */
@Controller('api/preview')
export class PreviewController {
  constructor(private readonly files: FilesService) {}

  @Get()
  async preview(
    @Query('path') path: string,
    @Query('t') token: string,
    @Res() res: Response,
  ): Promise<void> {
    const owner = this.files.ownerFromPreview(path, token);
    if (!owner) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('aperçu refusé');
      return;
    }
    const content = await this.files.read(owner, path);
    if (content === null) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('introuvable');
      return;
    }
    const dot = path.lastIndexOf('.');
    const ext = dot >= 0 ? path.slice(dot).toLowerCase() : '';
    res.writeHead(200, {
      'Content-Type': `${TYPES[ext] || 'text/plain'}; charset=utf-8`,
      'Content-Security-Policy': 'sandbox allow-scripts',
      'Cache-Control': 'no-store',
    });
    res.end(content);
  }
}
