import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import SignInButton from '@/components/SignInButton';
import ThemeToggle from '@/components/ThemeToggle';

const ERRORS: Record<string, string> = {
  OAuthAccountNotLinked:
    'Cette adresse Google est déjà liée à un autre compte Monco. Connecte-toi avec le compte d’origine.',
  AccessDenied: 'Connexion refusée : l’accès a été annulé.',
  Configuration: 'La connexion Google n’est pas encore configurée sur ce déploiement.',
  Verification: 'La connexion n’a pas pu être vérifiée. Réessaie dans un instant.',
  OAuthCallback: 'Google n’a pas pu terminer la connexion. Réessaie.',
  AccessDeniedAccount: 'Ce compte Google n’est pas autorisé.',
};

export default async function GatePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await auth();
  if (session?.user?.email) redirect('/chat');

  const params = await searchParams;
  const message = params?.error ? ERRORS[params.error] ?? 'La connexion a échoué. Réessaie.' : null;

  return (
    <main className="gate">
      <div className="gate-card">
        <div className="spread" style={{ marginBottom: 18 }}>
          <span className="label">Monco Coder</span>
          <ThemeToggle />
        </div>
        <h1 style={{ fontSize: 30, lineHeight: 1.15, marginBottom: 10 }}>
          Ton cahier de code,
          <br />
          avec Monco.
        </h1>
        <p className="muted" style={{ marginTop: 0, marginBottom: 22 }}>
          Écris du HTML, du CSS, du JavaScript et du Python. Monco corrige, explique, puis garde tes
          fichiers, ta mémoire et tes tâches bien à toi.
        </p>
        {message ? (
          <div className="notice" style={{ marginBottom: 16 }} role="alert">
            <span aria-hidden="true">✎</span>
            <span>{message}</span>
          </div>
        ) : null}
        <SignInButton />
        <p className="tiny muted" style={{ marginTop: 16, marginBottom: 0 }}>
          Connexion avec Google uniquement — aucun mot de passe à inventer.
        </p>
      </div>
    </main>
  );
}
