import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { InternalTokenService, Owner } from './internal-token.service.js';
import { UsersService } from '../users/users.service.js';

export const OWNER_KEY = 'owner';

export type RequestWithOwner = { headers: Record<string, unknown> } & Record<string, unknown>;

/**
 * Routes publiques : la sonde de santé et l'aperçu.
 * L'aperçu est protégé autrement : par un jeton signé qui lie le
 * propriétaire, le chemin exact et la date d'expiration.
 */
const PUBLIC_ROUTES = ['/api/health', '/api/preview'];

/**
 * Garde globale : toute route `/api/*` exige un jeton interne signé.
 * C'est le cloisonnement par compte : l'identité vient de la signature,
 * jamais d'un corps de requête.
 */
@Injectable()
export class InternalTokenGuard implements CanActivate {
  constructor(
    private readonly tokens: InternalTokenService,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithOwner>();
    const url = String(
      (req as { originalUrl?: string; url?: string }).originalUrl ||
        (req as { url?: string }).url ||
        '',
    );
    if (PUBLIC_ROUTES.some((p) => url === p || url.startsWith(`${p}?`) || url.startsWith(`${p}/`))) {
      return true;
    }
    const header = String(req.headers['authorization'] || '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) throw new UnauthorizedException('Connecte-toi pour continuer.');
    const identity = await this.tokens.verify(token);
    const owner: Owner = await this.users.resolveOwner(identity);
    req[OWNER_KEY] = owner;
    return true;
  }
}
