import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';

export type SupabaseUser = { id: string; email: string };

/**
 * Fait le lien entre l'identité Google et un compte Supabase Auth.
 *
 * L'application ne propose qu'un bouton Google, mais le registre des comptes
 * reste Supabase Auth : chaque identité Google est rattachée à un utilisateur
 * Supabase (créé sans mot de passe, donc non utilisable pour se connecter).
 * L'identifiant de ce compte sert de propriétaire : c'est lui qui cloisonne
 * les fichiers, la mémoire et les tâches.
 */
@Injectable()
export class SupabaseAuthService {
  private readonly log = new Logger(SupabaseAuthService.name);
  private readonly cache = new Map<string, { uid: string; at: number }>();
  private readonly ttl = 60 * 60 * 1000;

  private get enabled(): boolean {
    return Boolean(config.supabaseUrl && config.supabaseServiceKey);
  }

  private headers(): Record<string, string> {
    return {
      apikey: config.supabaseServiceKey,
      Authorization: `Bearer ${config.supabaseServiceKey}`,
      'Content-Type': 'application/json',
    };
  }

  /**
   * Renvoie l'identifiant Supabase de l'élève, en le créant au besoin.
   * En cas d'indisponibilité de Supabase Auth, on retombe sur un identifiant
   * local stable pour ne pas perdre l'accès aux données déjà enregistrées.
   */
  async ensureUid(email: string, name: string, picture?: string): Promise<string> {
    const key = email.trim().toLowerCase();
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < this.ttl) return hit.uid;
    if (!this.enabled) return this.fallback(key);

    try {
      const uid = await this.createOrFind(key, name, picture);
      this.cache.set(key, { uid, at: Date.now() });
      return uid;
    } catch (e) {
      this.log.warn(`Supabase Auth indisponible (${(e as Error).message}) : identifiant local.`);
      return this.fallback(key);
    }
  }

  private fallback(email: string): string {
    return `local:${email}`;
  }

  private async createOrFind(email: string, name: string, picture?: string): Promise<string> {
    const created = await this.postAdmin('/admin/users', {
      email,
      email_confirm: true,
      user_metadata: { name, picture: picture ?? null, provider: 'google' },
    });
    if (created?.id) return created.id;

    const existing = await this.findByEmail(email);
    if (existing?.id) return existing.id;
    throw new Error('compte introuvable');
  }

  private async postAdmin(path: string, body: unknown): Promise<SupabaseUser | null> {
    const r = await fetch(`${config.supabaseUrl}/auth/v1${path}`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const text = await r.text();
    if (r.ok) return text ? (JSON.parse(text) as SupabaseUser) : null;
    // 422 : le compte existe déjà (e-mail déjà utilisé).
    if (r.status === 422) return null;
    throw new Error(`Auth ${r.status} : ${text.slice(0, 160)}`);
  }

  /** Cherche un compte par e-mail dans l'annuaire administrateur. */
  private async findByEmail(email: string): Promise<SupabaseUser | null> {
    for (let page = 1; page <= 10; page++) {
      const r = await fetch(`${config.supabaseUrl}/auth/v1/admin/users?page=${page}&per_page=200`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw new Error(`Auth ${r.status}`);
      const data = (await r.json()) as { users?: { id: string; email?: string }[] };
      const users = data.users || [];
      const found = users.find((u) => (u.email || '').toLowerCase() === email);
      if (found) return { id: found.id, email };
      if (users.length < 200) break;
    }
    return null;
  }

  /** Mot de passe aléatoire jamais transmis : il n'existe que pour l'admin. */
  randomPassword(): string {
    return randomBytes(32).toString('base64url');
  }
}
