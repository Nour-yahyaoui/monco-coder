import { Body, Controller, Get, NotFoundException, Post, Query } from '@nestjs/common';
import { CurrentOwner } from '../auth/current-owner.decorator.js';
import { Owner } from '../auth/internal-token.service.js';
import { config } from '../config.js';
import { FilesService, safePath } from '../files/files.service.js';
import { NvidiaService } from '../nvidia/nvidia.service.js';
import { QuotaService } from '../quota/quota.service.js';
import { DataService } from './data.service.js';

@Controller('api')
export class DataController {
  constructor(
    private readonly data: DataService,
    private readonly files: FilesService,
    private readonly quota: QuotaService,
    private readonly nvidia: NvidiaService,
  ) {}

  @Get('data')
  async everything(@CurrentOwner() owner: Owner) {
    const [memory, tasks, fileList] = await Promise.all([
      this.data.memory(owner.id),
      this.data.tasks(owner.id),
      this.files.list(owner.id),
    ]);
    return { user: { id: owner.id, email: owner.email, name: owner.name }, memory, tasks, files: fileList };
  }

  @Get('history')
  async history(@CurrentOwner() owner: Owner, @Query('session') session = 'default') {
    return this.data.messages(owner.id, String(session).slice(0, 64));
  }

  @Get('file')
  async file(@CurrentOwner() owner: Owner, @Query('path') path: string) {
    const content = await this.files.read(owner.id, path);
    if (content === null) return { error: 'introuvable' };
    return { code: content };
  }

  /** Sauvegarde faite par l'élève dans l'éditeur : mêmes garde-fous. */
  @Post('file')
  async saveFile(@CurrentOwner() owner: Owner, @Body() body: { path?: string; content?: string }) {
    const path = safePath(String(body.path || ''));
    const content = String(body.content || '');
    await this.files.write(owner.id, path, content);
    return { path, bytes: Buffer.byteLength(content, 'utf8') };
  }

  @Get('preview-token')
  async previewToken(@CurrentOwner() owner: Owner, @Query('path') path: string) {
    const safe = safePath(path);
    const content = await this.files.read(owner.id, safe);
    if (content === null) throw new NotFoundException('Fichier introuvable.');
    const expiresAt = Date.now() + 30 * 60 * 1000;
    return { token: this.files.signPreview(owner.id, safe, expiresAt) };
  }

  @Get('models')
  async models(@CurrentOwner() owner: Owner) {
    const current = await this.data.getModel(owner.id);
    const list = await this.nvidia.listModels().catch(() => []);
    return { current, list };
  }

  @Post('model')
  async setModel(@CurrentOwner() owner: Owner, @Body() body: { model?: string }) {
    await this.data.setModel(owner.id, String(body.model || config.nvidiaModel).slice(0, 120));
    return {};
  }

  @Post('forget')
  async forget(@CurrentOwner() owner: Owner, @Body() body: { id?: number }) {
    await this.data.forget(owner.id, Number(body.id));
    return {};
  }

  @Get('usage')
  async usage(@CurrentOwner() owner: Owner) {
    return this.quota.usage(owner.id);
  }
}
