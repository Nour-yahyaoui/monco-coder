'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet, Workspace } from '@/lib/api';

const Editor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => (
    <div className="empty" style={{ margin: 12 }}>
      Chargement de l’éditeur…
    </div>
  ),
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

export default function CodeWorkspace() {
  const [files, setFiles] = useState<string[]>([]);
  const [active, setActive] = useState('');
  const [code, setCode] = useState('');
  const [view, setView] = useState<View>('code');
  const [previewUrl, setPreviewUrl] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [editorFailed, setEditorFailed] = useState(false);
  const [editorReady, setEditorReady] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setTheme((document.documentElement.dataset.theme as 'light' | 'dark') || 'light');
    const onTheme = () => setTheme((document.documentElement.dataset.theme as 'light' | 'dark') || 'light');
    window.addEventListener('monco-theme', onTheme);
    return () => window.removeEventListener('monco-theme', onTheme);
  }, []);

  // Si l'éditeur ne s'allume pas (réseau lent), on propose le repli texte.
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
      setFiles(data.files || []);
      setStatus('ready');
      return data.files || [];
    } catch {
      setStatus('error');
      return [];
    }
  }, []);

  useEffect(() => {
    void loadFiles().then((list) => {
      if (list.length) setActive((current) => current || list.find((f) => f.endsWith('.html')) || list[0]);
    });
  }, [loadFiles]);

  const openFile = useCallback(async (path: string) => {
    setActive(path);
    setMessage('');
    try {
      const data = await apiGet<{ code: string }>(`/file?path=${encodeURIComponent(path)}`);
      setCode(data.code ?? '');
    } catch {
      setCode('');
      setMessage('Impossible de lire ce fichier.');
    }
  }, []);

  const refreshPreview = useCallback(async () => {
    if (!active) return;
    try {
      const { token } = await apiGet<{ token: string }>(
        `/preview-token?path=${encodeURIComponent(active)}`,
      );
      setPreviewUrl(
        `/api/coder/preview?path=${encodeURIComponent(active)}&t=${encodeURIComponent(token)}&r=${reloadKey}`,
      );
    } catch {
      setPreviewUrl('');
      setMessage('Aperçu indisponible pour ce fichier.');
    }
  }, [active, reloadKey]);

  useEffect(() => {
    if (!active) return;
    void openFile(active);
  }, [active, openFile]);

  useEffect(() => {
    if (view === 'preview' || view === 'split') void refreshPreview();
  }, [view, refreshPreview]);

  const hasHtml = useMemo(() => files.some((f) => f.endsWith('.html')), [files]);

  if (status === 'loading') {
    return <div className="empty">Chargement de tes fichiers…</div>;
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
        <span className="label">{files.length} fichier{files.length > 1 ? 's' : ''}</span>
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
              onClick={() => {
                setReloadKey((k) => k + 1);
                void refreshPreview();
              }}
            >
              ↻ Actualiser
            </button>
          ) : null}
        </div>

        {view === 'code' || view === 'split' ? (
          <div className="pane-body" style={{ height: view === 'split' ? 'min(40vh, 340px)' : undefined }}>
            {editorFailed ? (
              <textarea
                className="field"
                style={{ height: '100%', fontFamily: 'var(--mono)', fontSize: 13, border: 0 }}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                spellCheck={false}
                aria-label="Contenu du fichier"
              />
            ) : (
              <Editor
                height="100%"
                language={languageOf(active)}
                value={code}
                theme={theme === 'dark' ? 'vs-dark' : 'vs'}
                options={{
                  readOnly: true,
                  minimap: { enabled: false },
                  wordWrap: 'on',
                  fontSize: 13,
                  fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                }}
                onMount={() => setEditorReady(true)}
                loading={<div className="empty">Chargement de l’éditeur…</div>}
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

      {message ? <div className="notice neutral">{message}</div> : null}

      <div className="sheet sheet-pad">
        <span className="label">Tous tes fichiers</span>
        <div className="list" style={{ marginTop: 8 }}>
          {files.map((file) => (
            <button
              key={file}
              type="button"
              className="row-item"
              onClick={() => void openFile(file)}
              style={{
                cursor: 'pointer',
                textAlign: 'left',
                borderColor: file === active ? 'var(--pen)' : 'var(--line)',
              }}
              aria-current={file === active ? 'true' : undefined}
            >
              <span className="grow name">{file}</span>
              <span className="tag">{file.split('.').pop()}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
