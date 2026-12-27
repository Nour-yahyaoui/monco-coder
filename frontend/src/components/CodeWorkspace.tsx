'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiGet, saveFile, Workspace } from '@/lib/api';
import { createTicket } from '@/lib/stream';

const Editor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => null,
});

const LANGUAGES: Record<string, string> = {
  html: 'html',
  css: 'css',
  js: 'javascript',
  py: 'python',
  json: 'json',
  md: 'markdown',
  txt: 'plaintext',
};

const languageOf = (path: string) => {
  const ext = path.split('.').pop()?.toLowerCase() || 'txt';
  return LANGUAGES[ext] || 'plaintext';
};

type View = 'code' | 'split' | 'preview';

/** Jeton d'aperçu : mis en cache 30 minutes comme le legacy. */
const tokenCache = new Map<string, { token: string; exp: number }>();

async function previewToken(path: string): Promise<string> {
  const cached = tokenCache.get(path);
  if (cached && cached.exp > Date.now() + 30000) return cached.token;
  const { token } = await apiGet<{ token: string }>(`/preview-token?path=${encodeURIComponent(path)}`);
  tokenCache.set(path, { token, exp: Date.now() + 30 * 60 * 1000 });
  return token;
}

export default function CodeWorkspace() {
  const [files, setFiles] = useState<string[]>([]);
  const [active, setActive] = useState('');
  const [code, setCode] = useState('');
  const [saved, setSaved] = useState(code);
  const [view, setView] = useState<View>('code');
  const [previewUrl, setPreviewUrl] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [editorReady, setEditorReady] = useState(false);
  const [editorFailed, setEditorFailed] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  // Jeton d'incrément : une réponse plus ancienne que la dernière est ignorée.
  const loadTicket = useRef(createTicket());

  useEffect(() => {
    setTheme((document.documentElement.dataset.theme as 'light' | 'dark') || 'light');
    const onTheme = () =>
      setTheme((document.documentElement.dataset.theme as 'light' | 'dark') || 'light');
    window.addEventListener('monco-theme', onTheme);
    return () => window.removeEventListener('monco-theme', onTheme);
  }, []);

  // Si l'éditeur ne s'allume pas (réseau lent), on garde le repli texte.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!editorReady) setEditorFailed(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [editorReady]);

  const loadFiles = useCallback(async () => {
    setStatus('loading');
    try {
      const data = await apiGet<Workspace>('/data');
      const list = data.files || [];
      setFiles(list);
      setStatus('ready');
      return list;
    } catch {
      setStatus('error');
      return [];
    }
  }, []);

  useEffect(() => {
    void loadFiles().then((list) => {
      if (list.length) {
        setActive((current) => current || list.find((f) => f.endsWith('.html')) || list[0]);
      }
    });
  }, [loadFiles]);

  // Un seul chargement par fichier : le clic ne redéclenche rien.
  useEffect(() => {
    if (!active) return;
    const ticket = loadTicket.current.next();
    let cancelled = false;
    (async () => {
      try {
        const data = await apiGet<{ code: string }>(`/file?path=${encodeURIComponent(active)}`);
        if (cancelled || ticket !== loadTicket.current.current()) return;
        setCode(data.code ?? '');
        setSaved(data.code ?? '');
      } catch {
        if (cancelled || ticket !== loadTicket.current.current()) return;
        setCode('');
        setSaved('');
        setMessage('Impossible de lire ce fichier.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active]);

  const refreshPreview = useCallback(
    async (key: number) => {
      if (!active) return;
      try {
        const token = await previewToken(active);
        setPreviewUrl(
          `/api/coder/preview?path=${encodeURIComponent(active)}&t=${encodeURIComponent(token)}&r=${key}`,
        );
      } catch {
        setPreviewUrl('');
        setMessage('Aperçu indisponible pour ce fichier.');
      }
    },
    [active],
  );

  useEffect(() => {
    if (view === 'preview' || view === 'split') void refreshPreview(reloadKey);
  }, [view, reloadKey, refreshPreview]);

  const dirty = code !== saved;
  const hasHtml = useMemo(() => files.some((f) => f.endsWith('.html')), [files]);

  const persist = async () => {
    if (!active || !dirty) return;
    setSaving(true);
    try {
      await saveFile(active, code);
      setSaved(code);
      setMessage('Enregistré.');
      setTimeout(() => setMessage(''), 1800);
      setReloadKey((k) => k + 1);
    } catch (e) {
      setMessage((e as Error).message || 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  if (status === 'loading') {
    return (
      <div className="stack" aria-busy="true">
        <div className="skeleton skeleton-title" />
        <div className="skeleton skeleton-bubble" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="notice">
        <span aria-hidden="true">✎</span>
        <div>
          Tes fichiers ne se chargent pas.
          <div style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-sm" onClick={() => void loadFiles()}>
              Réessayer
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (files.length === 0) {
    return (
      <div className="stack">
        <div className="empty">
          <p style={{ marginTop: 0 }}>
            <strong>Aucun fichier pour l’instant.</strong> Demande à Monco d’en écrire un depuis
            l’onglet « Coder ».
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="workspace">
      <div className="spread">
        <h1 style={{ fontSize: 22 }}>Fichiers</h1>
        <span className="label">
          {files.length} fichier{files.length > 1 ? 's' : ''}
        </span>
      </div>

      <div className="strip" role="tablist" aria-label="Fichiers">
        {files.map((file) => (
          <button
            key={file}
            type="button"
            role="tab"
            aria-selected={file === active}
            onClick={() => setActive(file)}
          >
            {file}
          </button>
        ))}
      </div>

      <div className="tabs" role="group" aria-label="Vue">
        <button type="button" aria-pressed={view === 'code'} onClick={() => setView('code')}>
          Code
        </button>
        <button
          type="button"
          aria-pressed={view === 'split'}
          onClick={() => setView('split')}
          disabled={!hasHtml}
        >
          Côte à côte
        </button>
        <button
          type="button"
          aria-pressed={view === 'preview'}
          onClick={() => setView('preview')}
          disabled={!hasHtml}
        >
          Aperçu
        </button>
      </div>

      <div className="pane">
        <div className="pane-head">
          <span className="grow name" style={{ fontFamily: 'var(--mono)', fontSize: 13 }}>
            {active || '—'}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={async () => {
              await navigator.clipboard?.writeText(code);
              setMessage('Copié.');
              setTimeout(() => setMessage(''), 1500);
            }}
          >
            Copier
          </button>
          {hasHtml ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              ↻ Actualiser
            </button>
          ) : null}
        </div>

        {view === 'code' || view === 'split' ? (
          <div
            className="pane-body"
            style={{ height: view === 'split' ? 'min(40vh, 340px)' : undefined }}
          >
            {/* Dégradé progressif : le code est lisible avant l'éditeur. */}
            {editorReady ? (
              <Editor
                height="100%"
                language={languageOf(active)}
                value={code}
                theme={theme === 'dark' ? 'vs-dark' : 'vs'}
                onChange={(value) => setCode(value ?? '')}
                options={{
                  minimap: { enabled: false },
                  wordWrap: 'on',
                  fontSize: 13,
                  fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  padding: { top: 10 },
                }}
                onMount={() => setEditorReady(true)}
              />
            ) : (
              <textarea
                className="code-fallback"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                spellCheck={false}
                aria-label={`Contenu de ${active}`}
              />
            )}
          </div>
        ) : null}

        {view === 'split' || view === 'preview' ? (
          <div className="pane-body" style={{ height: 'min(50vh, 420px)' }}>
            {previewUrl ? (
              <iframe
                className="preview-frame"
                title="Aperçu du fichier"
                src={previewUrl}
                sandbox="allow-scripts"
              />
            ) : (
              <div className="empty" style={{ border: 0, margin: 12 }}>
                Aperçu en préparation…
              </div>
            )}
          </div>
        ) : null}
      </div>

      {view === 'preview' && previewUrl ? (
        <a className="btn btn-sm" href={previewUrl} target="_blank" rel="noreferrer">
          Ouvrir l’aperçu dans un onglet
        </a>
      ) : null}

      <div className="row-item" style={{ gap: 8 }}>
        <span className="grow tiny muted">
          {dirty ? 'Modifications non enregistrées.' : 'Fichier à jour.'}
        </span>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => void persist()}
          disabled={!dirty || saving}
        >
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>

      {message ? <div className="notice neutral">{message}</div> : null}
      {editorFailed ? (
        <div className="notice neutral">
          <span aria-hidden="true">·</span>
          <span>Éditeur avancé indisponible : le mode texte simple est utilisé.</span>
        </div>
      ) : null}
    </div>
  );
}
