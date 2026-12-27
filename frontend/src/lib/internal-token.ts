import { SignJWT } from 'jose';

export type Identity = {
  id: string;
  email: string;
  name: string;
  picture?: string;
};

const encoder = new TextEncoder();

/**
 * Jeton interne signé (HS256) transmis à l'API Monco Coder.
 *
 * Il est fabriqué côté serveur Next.js : le secret partagé ne quitte jamais
 * le serveur, et le navigateur ne reçoit qu'un jeton court qui ne vaut que
 * pour l'élève connecté.
 */
export async function internalToken(user: Identity): Promise<string> {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) throw new Error("INTERNAL_API_SECRET n'est pas configuré.");
  return new SignJWT({
    email: user.email,
    name: user.name,
    picture: user.picture ?? '',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(encoder.encode(secret));
}
