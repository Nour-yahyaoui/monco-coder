'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost, Profile } from '@/lib/api';
import SignOutButton from './SignOutButton';

type Models = { current: string; list: string[] };
type Usage = { messagesUsed: number; messagesPerDay: number };

export default function AccountPanel() {
  const [me, setMe] = useState<Profile | null>(null);
  const [models, setModels] = useState<Models | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const [profile, modelList, quota] = await Promise.all([
        apiGet<Profile>('/me'),
        apiGet<Models>('/models'),
        apiGet<Usage>('/usage'),
      ]);
      setMe(profile);
      setModels(modelList);
      setUsage(quota);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const chooseModel = async (model: string) => {
    try {
      await apiPost('/model', { model });
      setModels((prev) => (prev ? { ...prev, current: model } : prev));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setSaved(false);
    }
  };

  if (status === 'loading') return <div className="empty">Chargement de ton compte…</div>;

  if (status === 'error') {
    return (
      <div className="notice">
        <span aria-hidden="true">✎</span>
        <div>
          Ton compte ne se charge pas.
          <div style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-sm" onClick={() => void load()}>
              Réessayer
            </button>
          </div>
        </div>
      </div>
    );
  }

  const options = Array.from(new Set([models?.current ?? '', ...(models?.list ?? [])])).filter(Boolean);

  return (
    <div className="stack">
      <h1 style={{ fontSize: 22 }}>Compte</h1>

      <div className="sheet sheet-pad stack">
        <div className="spread">
          <div className="spread" style={{ gap: 12, minWidth: 0 }}>
            {me?.picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="avatar" src={me.picture} alt="" width={40} height={40} />
            ) : (
              <span className="avatar" aria-hidden="true" />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>{me?.name || 'Élève'}</div>
              <div className="tiny muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {me?.email}
              </div>
            </div>
          </div>
        </div>
        <p className="tiny muted" style={{ margin: 0 }}>
          Connecté avec Google. Ton espace (fichiers, mémoire, tâches) n’est visible que par toi.
        </p>
      </div>

      <div className="sheet sheet-pad stack">
        <div className="spread">
          <span className="label">Modèle de code</span>
          {saved ? <span className="tag done">Enregistré</span> : null}
        </div>
        <label className="sr-only" htmlFor="model">
          Modèle
        </label>
        <select
          id="model"
          className="field"
          value={models?.current ?? ''}
          onChange={(event) => void chooseModel(event.target.value)}
        >
          {options.map((model) => (
            <option key={model} value={model}>
              {model}
            </option>
          ))}
        </select>
        <p className="tiny muted" style={{ margin: 0 }}>
          Le modèle que Monco utilise pour t’expliquer et écrire ton code.
        </p>
      </div>

      {usage ? (
        <div className="sheet sheet-pad stack">
          <span className="label">Quota du jour</span>
          <div style={{ fontFamily: 'var(--serif)', fontSize: 26 }}>
            {usage.messagesUsed} / {usage.messagesPerDay}
          </div>
          <p className="tiny muted" style={{ margin: 0 }}>
            Messages envoyés aujourd’hui. Le compte se réinitialise chaque nuit.
          </p>
        </div>
      ) : null}

      <div className="sheet sheet-pad stack">
        <span className="label">Sécurité</span>
        <SignOutButton />
      </div>
    </div>
  );
}
