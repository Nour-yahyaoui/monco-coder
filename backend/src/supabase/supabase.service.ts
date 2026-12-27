import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { config, dbEnabled } from '../config';

/**
 * Accès à la base Postgres hébergée (PostgREST), côté serveur uniquement.
 * La clé de service ne quitte jamais le backend.
 */
@Injectable()
export class SupabaseService {
  private readonly base = config.supabaseUrl;
  private headers(): Record<string, string> {
    return {
      apikey: config.supabaseServiceKey,
      Authorization: `Bearer ${config.supabaseServiceKey}`,
      'Content-Type': 'application/json',
    };
  }

  private ensure(): void {
    if (!dbEnabled()) {
      throw new ServiceUnavailableException('Base de données non configurée.');
    }
  }

  /** Filtre PostgREST : owner=eq.<valeur> */
  static eq(value: string): string {
    return `eq.${value}`;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    this.ensure();
    const r = await fetch(`${this.base}/rest/v1/${path}`, {
      ...init,
      headers: { ...this.headers(), ...(init.headers as Record<string, string> | undefined) },
    });
    if (!r.ok) {
      const detail = await r.text().catch(() => '');
      throw new Error(`PostgREST ${r.status} sur ${path} : ${detail.slice(0, 200)}`);
    }
    if (r.status === 204) return undefined as T;
    const text = await r.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** Nombre de lignes correspondant à une requête (en-tête Content-Range). */
  async count(path: string): Promise<number> {
    this.ensure();
    const r = await fetch(`${this.base}/rest/v1/${path}`, {
      headers: { ...this.headers(), Prefer: 'count=exact', Range: '0-0' },
    });
    if (!r.ok) return 0;
    const range = r.headers.get('content-range') || '';
    const total = Number(range.split('/')[1] ?? '0');
    return Number.isFinite(total) ? total : 0;
  }

  async insert<T>(table: string, rows: unknown[]): Promise<void> {
    await this.request(`${table}?return=minimal`, {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(rows),
    });
  }

  async upsert<T>(table: string, rows: unknown[], onConflict: string): Promise<T[]> {
    return this.request<T[]>(`${table}?on_conflict=${onConflict}&select=*`, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(rows),
    });
  }

  async update<T>(table: string, filter: string, patch: unknown): Promise<T[]> {
    return this.request<T[]>(`${table}?${filter}&select=*`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
  }

  async remove(table: string, filter: string): Promise<void> {
    await this.request(`${table}?${filter}`, { method: 'DELETE' });
  }

  /** Insertion tolérante aux doublons : ignore les conflits uniques. */
  async insertIgnore(table: string, rows: unknown[]): Promise<void> {
    await this.request(`${table}?on_conflict=do_nothing&return=minimal`, {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify(rows),
    });
  }
}
