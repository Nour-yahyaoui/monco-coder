'use client';

/** Identifiant de conversation : stable dans l'onglet, propre à l'élève. */
export function currentSession(): string {
  if (typeof window === 'undefined') return 'default';
  const key = 'monco-coder.session';
  const existing = window.localStorage.getItem(key);
  if (existing) return existing;
  const fresh =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `s${Date.now()}${Math.random().toString(16).slice(2)}`;
  window.localStorage.setItem(key, fresh);
  return fresh;
}

export function newSession(): string {
  const fresh =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `s${Date.now()}${Math.random().toString(16).slice(2)}`;
  window.localStorage.setItem('monco-coder.session', fresh);
  return fresh;
}
