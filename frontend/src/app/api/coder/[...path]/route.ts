import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { internalToken } from '@/lib/internal-token';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Ctx = { params: Promise<{ path: string[] }> };

/**
 * Passerelle entre le navigateur et l'API Monco Coder.
 *
 * Le secret interne reste côté serveur : le navigateur ne reçoit jamais que
 * des réponses. Le flux du chat est relayé tel quel (NDJSON) pour que la
 * réponse s'écrive au fur et à mesure.
 */
async function proxy(req: NextRequest, ctx: Ctx): Promise<Response> {
  const session = await auth();
  const user = session?.user;
  if (!user?.email) {
    return NextResponse.json({ error: 'Non connecté.' }, { status: 401 });
  }

  const { path } = await ctx.params;
  const target = path.join('/');
  const base = (process.env.BACKEND_URL || 'http://127.0.0.1:3001').replace(/\/+$/, '');
  const url = new URL(`${base}/api/${target}`);
  url.search = req.nextUrl.search;

  let token = '';
  try {
    token = await internalToken({
      id: user.id,
      email: user.email,
      name: user.name ?? user.email,
      picture: user.picture,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: req.method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: hasBody ? await req.text() : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(120000),
    });
  } catch (e) {
    // L'API injoignable n'est pas une erreur du navigateur : on le dit.
    console.error(`Monco Coder — appel API impossible (${target}) :`, e);
    return NextResponse.json(
      { error: `API Monco Coder injoignable : ${(e as Error).message}` },
      { status: 502 },
    );
  }

  if (!upstream.ok) {
    // Le corps amont est renvoyé tel quel à l'élève ; on garde une trace
    // côté serveur pour diagnostiquer sans exposer de détail au navigateur.
    const detail = await upstream.clone().text().catch(() => '');
    console.error(
      `Monco Coder — ${req.method} ${target} répond ${upstream.status} : ${detail.slice(0, 300)}`,
    );
  }

  const headers = new Headers();
  const contentType = upstream.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);
  headers.set('Cache-Control', 'no-store');
  // L'aperçu est servi dans une iframe sandboxée : origine opaque, pas de
  // session, aucune fuite vers l'application.
  if (target === 'preview') {
    headers.set('Content-Security-Policy', 'sandbox allow-scripts');
    headers.set('X-Frame-Options', 'SAMEORIGIN');
  }

  return new Response(upstream.body, { status: upstream.status, headers });
}

export async function GET(req: NextRequest, ctx: Ctx): Promise<Response> {
  return proxy(req, ctx);
}

export async function POST(req: NextRequest, ctx: Ctx): Promise<Response> {
  return proxy(req, ctx);
}

export async function DELETE(req: NextRequest, ctx: Ctx): Promise<Response> {
  return proxy(req, ctx);
}
