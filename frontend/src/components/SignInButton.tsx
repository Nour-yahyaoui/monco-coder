'use client';

import { signIn } from 'next-auth/react';
import { useState } from 'react';
import { GoogleIcon } from './Icons';

export default function SignInButton() {
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      className="google-btn"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void signIn('google', { redirectTo: '/chat' });
      }}
    >
      <GoogleIcon />
      {busy ? 'Connexion…' : 'Continuer avec Google'}
    </button>
  );
}
