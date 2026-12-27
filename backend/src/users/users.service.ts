import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service.js';
import { SupabaseAuthService } from '../supabase/supabase-auth.service.js';
import { Identity, Owner } from '../auth/internal-token.service.js';

export type UserRow = {
  id: string;
  email: string;
  name: string;
  picture: string | null;
  google_id: string | null;
  created: string;
};

const TABLE = 'coder_users';

/**
 * Les comptes viennent de Google : on rattache chaque identité Google à un
 * utilisateur Supabase Auth, puis on garde la ligne `coder_users` à jour.
 * Le `owner` utilisé partout est l'identifiant de ce compte.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly db: SupabaseService,
    private readonly auth: SupabaseAuthService,
  ) {}

  /** Identité Google -> propriétaire effectif (compte Supabase Auth). */
  async resolveOwner(identity: Identity): Promise<Owner> {
    const uid = await this.auth.ensureUid(identity.email, identity.name, identity.picture);
    await this.upsertProfile(uid, identity);
    return {
      id: uid,
      email: identity.email,
      name: identity.name,
      picture: identity.picture,
      googleId: identity.sub,
    };
  }

  /** Le profil affiché peut changer sur Google : on le rafraîchit. */
  private async upsertProfile(uid: string, identity: Identity): Promise<void> {
    const existing = await this.db.request<UserRow[]>(
      `${TABLE}?email=${SupabaseService.eq(identity.email)}&select=*&limit=1`,
    );
    if (existing && existing[0]) {
      if (existing[0].name !== identity.name || existing[0].picture !== (identity.picture ?? null)) {
        await this.db.update(TABLE, `id=${SupabaseService.eq(existing[0].id)}`, {
          name: identity.name,
          picture: identity.picture ?? null,
          google_id: identity.sub,
        });
      }
      return;
    }
    await this.db.upsert<UserRow>(
      TABLE,
      [
        {
          id: uid.startsWith('local:') ? undefined : uid,
          email: identity.email,
          name: identity.name || identity.email,
          picture: identity.picture ?? null,
          google_id: identity.sub,
          created: new Date().toISOString(),
        },
      ],
      'email',
    );
  }

  async find(uid: string): Promise<UserRow | null> {
    const rows = await this.db.request<UserRow[]>(
      `${TABLE}?id=${SupabaseService.eq(uid)}&select=*&limit=1`,
    );
    return rows && rows[0] ? rows[0] : null;
  }
}
