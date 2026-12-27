'use client';

import { signOut } from 'next-auth/react';

export default function SignOutButton() {
  return (
    <button type="button" className="btn btn-pen" onClick={() => void signOut({ redirectTo: '/' })}>
      Se déconnecter
    </button>
  );
}
