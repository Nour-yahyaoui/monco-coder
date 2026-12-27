import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ALLOWED_EXT, config } from '../config.js';
import { SupabaseService } from '../supabase/supabase.service.js';

const TABLE = 'coder_files';

export type FileRow = {
  id: number;
  owner: string;
  path: string;
  content: string;
  updated: string;
};

/**
 * Chemin relatif sûr : pas de traversée, extension autorisée.
 * Renvoie le chemin normalisé, ou lève une erreur.
 */
export function safePath(input: string): string {
  const parts = String(input || '')
    .replaceAll('\\', '/')
    .split('/')
    .filter(Boolean);
  if (!parts.length) throw new BadRequestException('Chemin vide.');
  if (parts.some((p) => p === '.' || p === '..')) throw new BadRequestException('Chemin interdit.');
  const clean = parts.join('/');
  if (clean.length > 200) throw new BadRequestException('Chemin trop long.');
  if (!ALLOWED_EXT.test(clean)) {
    throw new BadRequestException("Extension non autorisée (html, css, js, py, json, txt, md).");
  }
  return clean;
}

@Injectable()
export class FilesService {
  constructor(private readonly db: SupabaseService) {}

  async list(owner: string): Promise<string[]> {
    const rows = await this.db.request<FileRow[]>(
      `${TABLE}?owner=${SupabaseService.eq(owner)}&select=path&order=path.asc`,
    );
    return rows.map((r) => r.path);
  }

  async read(owner: string, path: string): Promise<string | null> {
    const rows = await this.db.request<FileRow[]>(
      `${TABLE}?owner=${SupabaseService.eq(owner)}&path=${SupabaseService.eq(path)}&select=content&limit=1`,
    );
    return rows && rows[0] ? rows[0].content : null;
  }

  async write(owner: string, path: string, content: string): Promise<void> {
    if (Buffer.byteLength(content, 'utf8') > config.quota.fileBytes) {
      throw new BadRequestException(`Fichier trop long (max ${config.quota.fileBytes} octets).`);
    }
    const count = await this.db.count(`${TABLE}?owner=${SupabaseService.eq(owner)}`);
    const existing = await this.db.request<FileRow[]>(
      `${TABLE}?owner=${SupabaseService.eq(owner)}&path=${SupabaseService.eq(path)}&select=id&limit=1`,
    );
    if (!existing?.length && count >= config.quota.filesPerUser) {
      throw new BadRequestException(`Quota atteint : ${config.quota.filesPerUser} fichiers.`);
    }
    await this.db.upsert(
      TABLE,
      [{ owner, path, content, updated: new Date().toISOString() }],
      'owner,path',
    );
  }

  async require(owner: string, path: string): Promise<string> {
    const content = await this.read(owner, path);
    if (content === null) throw new NotFoundException('Fichier introuvable.');
    return content;
  }

  /** Jeton signé pour l'aperçu : l'iframe sandboxée ne reçoit pas le cookie. */
  signPreview(owner: string, path: string, expiresAt: number): string {
    const secret = config.previewSecret || config.supabaseServiceKey;
    const signature = createHmac('sha256', secret)
      .update(`${owner}\n${path}\n${expiresAt}`)
      .digest('base64url');
    return `${Buffer.from(owner).toString('base64url')}.${expiresAt}.${signature}`;
  }

  /** Renvoie le propriétaire si le jeton est valide pour ce chemin. */
  ownerFromPreview(path: string, token: string): string | null {
    if (!token) return null;
    const parts = String(token).split('.');
    if (parts.length !== 3) return null;
    const [encodedOwner, expiresAt, signature] = parts;
    if (!expiresAt || !signature || Number(expiresAt) < Date.now()) return null;
    let owner: string;
    try {
      owner = Buffer.from(encodedOwner, 'base64url').toString('utf8');
    } catch {
      return null;
    }
    const secret = config.previewSecret || config.supabaseServiceKey;
    const expected = createHmac('sha256', secret)
      .update(`${owner}\n${path}\n${expiresAt}`)
      .digest('base64url');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return owner;
  }
}
