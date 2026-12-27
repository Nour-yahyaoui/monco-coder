import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';

/**
 * Auth.js (v5) — connexion Google uniquement.
 *
 * Aucun formulaire e-mail/mot de passe : la seule porte d'entrée du produit
 * est « Continuer avec Google ». Les identifiants OAuth restent côté serveur
 * (AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET).
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID ?? '',
      clientSecret: process.env.AUTH_GOOGLE_SECRET ?? '',
      allowDangerousEmailAccountLinking: false,
    }),
  ],
  pages: {
    signIn: '/',
    error: '/',
  },
  session: {
    strategy: 'jwt',
    maxAge: 60 * 60 * 24 * 30,
  },
  callbacks: {
    async jwt({ token, account, profile }) {
      if (account && profile) {
        token.sub = String(profile.sub ?? token.sub ?? '');
        token.email = String(profile.email ?? token.email ?? '');
        token.name = String(profile.name ?? token.name ?? '');
        token.picture = String(profile.picture ?? token.picture ?? '');
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = String(token.sub ?? '');
        session.user.email = String(token.email ?? '');
        session.user.name = String(token.name ?? '');
        session.user.picture = String(token.picture ?? '');
      }
      return session;
    },
  },
});
