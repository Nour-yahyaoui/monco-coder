import { BadGatewayException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { config, dbEnabled } from '../config.js';

/**
 * Accès à la base Postgres hébergée (PostgREST), côté serveur uniquement.
 * La clé de service ne quitte jamais le backend.
 */
@Injectable()
export class SupabaseService {
  private readonly log = new Logger(SupabaseService.name);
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
    let r: Response;
    try {
      r = await fetch(`${this.base}/rest/v1/${path}`, {
        ...init,
        headers: { ...this.headers(), ...(init.headers as Record<string, string> | undefined) },
        signal: init.signal ?? AbortSignal.timeout(15000),
      });
    } catch (e) {
      // Réseau coupé ou base injoignable : ce n'est pas une faute de l'élève.
      this.log.error(`PostgREST injoignable sur ${path} : ${(e as Error).message}`);
      throw new ServiceUnavailableException('Base de données injoignable.');
    }
    if (!r.ok) {
      const detail = await r.text().catch(() => '');
      this.log.error(`PostgREST ${r.status} sur ${path} : ${detail.slice(0, 300)}`);
      // 401/403 : la clé de service est refusée. 4xx/5xx : la requête est
      // rejetée en amont. Dans les deux cas, l'API ne doit pas répondre 500.
      if (r.status === 401 || r.status === 403) {
        throw new ServiceUnavailableException('Base de données inaccessible (clé refusée).');
      }
      throw new BadGatewayException(`Base de données : erreur ${r.status} sur ${path}.`);
    }
    if (r.status === 204) return undefined as T;
    const text = await r.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /**
   * Vérifie que la base répond, sans rien écrire.
   * Une sonde de santé qui dit « tout va bien » alors que la base est
   * injoignable ne sert à rien : celle-ci annonce l'état réel.
   */
  async ping(): Promise<'up' | 'down' | 'not-configured'> {
    if (!dbEnabled()) return 'not-configured';
    try {
      const r = await fetch(`${this.base}/rest/v1/coder_users?select=id&limit=1`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(8000),
      });
      return r.ok ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  /** Nombre de lignes correspondant à une requête (en-tête Content-Range). */
  async count(path: string): Promise<number> {
    this.ensure();
    try {
      const r = await fetch(`${this.base}/rest/v1/${path}`, {
        headers: { ...this.headers(), Prefer: 'count=exact', Range: '0-0' },
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) {
        this.log.warn(`Comptage impossible sur ${path} (${r.status}).`);
        return 0;
      }
      const range = r.headers.get('content-range') || '';
      const total = Number(range.split('/')[1] ?? '0');
      return Number.isFinite(total) ? total : 0;
    } catch (e) {
      this.log.warn(`Comptage impossible sur ${path} : ${(e as Error).message}`);
      return 0;
    }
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
