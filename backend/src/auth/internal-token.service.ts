import { Injectable, UnauthorizedException } from '@nestjs/common';
import { jwtVerify } from 'jose';
import { config } from '../config.js';

/** Identité Google vérifiée par la signature du jeton interne. */
export type Identity = {
  sub: string;
  email: string;
  name: string;
  picture?: string;
};

/** Propriétaire effectif : c'est lui qui cloisonne toutes les données. */
export type Owner = {
  id: string;
  email: string;
  name: string;
  picture?: string;
  googleId: string;
};

const encoder = new TextEncoder();

@Injectable()
export class InternalTokenService {
  private key(): Uint8Array | null {
    return config.internalSecret ? encoder.encode(config.internalSecret) : null;
  }

  /**
   * Vérifie le jeton interne signé par le front (HS256).
   * Le backend ne fait confiance qu'à la signature : un identifiant brut
   * envoyé par le navigateur ne peut jamais passer.
   */
  async verify(token: string): Promise<Identity> {
    const key = this.key();
    if (!key) throw new UnauthorizedException("INTERNAL_API_SECRET n'est pas configuré.");
    try {
      const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
      const sub = String(payload.sub || '');
      const email = String(payload.email || '').toLowerCase();
      if (!sub || !email) throw new Error('payload incomplet');
      return {
        sub,
        email,
        name: String(payload.name || email),
        picture: payload.picture ? String(payload.picture) : undefined,
      };
    } catch {
      throw new UnauthorizedException('Session invalide.');
    }
  }
}
