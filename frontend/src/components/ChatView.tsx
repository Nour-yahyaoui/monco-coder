'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiGet, ChatEvent, MessageItem, streamChat, Workspace } from '@/lib/api';
import { markdown } from '@/lib/markdown';
import { currentSession, newSession } from '@/lib/session';
import { createBatcher, shouldFollow } from '@/lib/stream';

type Bubble = { role: 'user' | 'assistant'; content: string; failed?: boolean };
type Note = { id: number; kind: 'pen' | 'amber' | 'neutral'; text: string };

const SUGGESTIONS = [
  'Crée une calculatrice élégante en HTML, CSS et JS',
  'Explique-moi le tri à bulles avec un code Python',
  'Fais un quiz sur les tableaux',
];

/** Bulle : le HTML est calculé une seule fois par version du texte. */
function BubbleBody({ content }: { content: string }) {
  const html = useMemo(() => markdown(content), [content]);
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

let noteId = 0;

export default function ChatView() {
  const [messages, setMessages] = useState<Bubble[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [sending, setSending] = useState(false);
  const [step, setStep] = useState('');
  const [input, setInput] = useState('');
  const [usage, setUsage] = useState<{ messagesUsed: number; messagesPerDay: number } | null>(null);

  const session = useRef<string>('');
  const logRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Les fragments arrivent plus vite que l'écran : on les regroupe.
  const stick = useRef(true);
  const gotContent = useRef(false);

  const flush = useCallback((chunk: string) => {
    if (!chunk) return;
    setMessages((prev) => {
      const next = [...prev];
      const last = next[next.length - 1];
      if (last) next[next.length - 1] = { ...last, content: last.content + chunk };
      return next;
    });
  }, []);

  // Un seul lot de fragments est écrit par image d'animation.
  const batcher = useMemo(() => createBatcher(flush), [flush]);
  const pushDelta = useCallback((text: string) => batcher.push(text), [batcher]);

  const scrollToEnd = useCallback((force = false) => {
    const log = logRef.current;
    if (!log) return;
    if (!force && !stick.current) return;
    log.scrollTop = log.scrollHeight;
  }, []);

  const loadHistory = useCallback(async () => {
    setStatus('loading');
    try {
      session.current = currentSession();
      const history = await apiGet<MessageItem[]>(
        `/history?session=${encodeURIComponent(session.current)}`,
      );
      setMessages(
        history.map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content })),
      );
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  const refreshUsage = useCallback(async () => {
    try {
      setUsage(await apiGet<{ messagesUsed: number; messagesPerDay: number }>('/usage'));
    } catch {
      /* le quota est secondaire */
    }
  }, []);

  useEffect(() => {
    void loadHistory();
    void refreshUsage();
  }, [loadHistory, refreshUsage]);

  useEffect(() => {
    scrollToEnd();
  }, [messages, notes, scrollToEnd]);

  // Pendant la réflexion : si rien n'arrive après 6 s, on le dit.
  useEffect(() => {
    if (!sending) return;
    const timer = window.setTimeout(() => {
      if (!gotContent.current) setStep('Monco réfléchit, ça peut prendre un moment…');
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [sending]);

  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    const onScroll = () => {
      stick.current = shouldFollow(log.scrollHeight - log.scrollTop - log.clientHeight);
    };
    log.addEventListener('scroll', onScroll, { passive: true });
    return () => log.removeEventListener('scroll', onScroll);
  }, [status]);

  const refreshFiles = useCallback(async () => {
    try {
      const data = await apiGet<Workspace>('/data');
      setFiles(data.files || []);
    } catch {
      /* la liste des fichiers est secondaire */
    }
  }, []);

  const pushNote = useCallback((kind: Note['kind'], text: string) => {
    setNotes((prev) => [...prev, { id: ++noteId, kind, text }]);
  }, []);

  const send = useCallback(
    async (raw?: string) => {
      const message = (raw ?? input).trim();
      if (!message || sending) return;
      if (!session.current) session.current = currentSession();

      const controller = new AbortController();
      abortRef.current = controller;

      setSending(true);
      setStep('');
      setInput('');
      setNotes([]);
      stick.current = true;
      gotContent.current = false;
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: message },
        { role: 'assistant', content: '' },
      ]);
      scrollToEnd(true);

      const updateLast = (fn: (text: string) => string) => {
        setMessages((prev) => {
          const next = [...prev];
          const last = next[next.length - 1];
          if (last) next[next.length - 1] = { ...last, content: fn(last.content) };
          return next;
        });
      };

      const handle = (event: ChatEvent) => {
        if (event.type === 'delta') {
          gotContent.current = true;
          pushDelta(event.text);
          scrollToEnd();
        }
        if (event.type === 'step') {
          setStep(event.label);
        }
        if (event.type === 'code') {
          pushNote('neutral', `Fichier écrit : ${event.path}`);
          void refreshFiles();
        }
        if (event.type === 'task') {
          pushNote(event.done ? 'neutral' : 'amber', `Tâche : ${event.title}`);
        }
        if (event.type === 'memory') {
          pushNote('neutral', 'Mémoire mise à jour.');
        }
        if (event.type === 'warn') {
          pushNote('pen', event.message);
        }
        if (event.type === 'done') {
          // On garde le texte déjà.streamé : le remplacer ferait sauter l'écran.
          if (event.reply) updateLast((text) => (text.trim() ? text : event.reply));
          setStep('');
        }
        if (event.type === 'error') {
          pushNote('pen', event.error);
          updateLast((text) => text || 'La demande n’a pas pu aboutir.');
          setStep('');
        }
      };

      try {
        await streamChat(message, session.current, handle, controller.signal);
      } catch (e) {
        const aborted = (e as Error).name === 'AbortError';
        updateLast((text) => text || (aborted ? 'Réponse interrompue.' : 'La connexion a été coupée.'));
        if (!aborted) pushNote('pen', (e as Error).message || 'Connexion interrompue.');
        // Un tour raté ou arrêté reste rejouable d'un geste.
        setMessages((prev) => {
          const next = [...prev];
          const last = next[next.length - 1];
          if (last) next[next.length - 1] = { ...last, failed: true };
          return next;
        });
      } finally {
        // Fin de tour : on vide le tampon pour ne perdre aucun fragment.
        batcher.flush();
        abortRef.current = null;
        setSending(false);
        setStep('');
        scrollToEnd();
        void refreshUsage();
      }
    },
    [batcher, input, pushDelta, pushNote, refreshFiles, scrollToEnd, sending],
  );

  const stop = () => {
    abortRef.current?.abort();
  };

  const retry = (index: number) => {
    const previous = messages[index - 1];
    if (!previous || previous.role !== 'user') return;
    // On retire le message et sa réponse ratée : l'envoi les recrée.
    setMessages((prev) => prev.slice(0, index - 1));
    void send(previous.content);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  };

  const onInput = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(event.target.value);
    event.target.style.height = 'auto';
    event.target.style.height = `${Math.min(event.target.scrollHeight, 160)}px`;
  };

  if (status === 'loading') {
    return (
      <div className="stack" aria-busy="true">
        <div className="skeleton skeleton-title" />
        <div className="skeleton skeleton-bubble" />
        <div className="skeleton skeleton-bubble short" />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="notice">
        <span aria-hidden="true">✎</span>
        <div>
          Impossible de lire ton cahier. Vérifie la connexion puis réessaie.
          <div style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-sm" onClick={() => void loadHistory()}>
              Réessayer
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="spread">
        <h1 style={{ fontSize: 22 }}>Ton cahier</h1>
        <div className="spread" style={{ gap: 10 }}>
          {usage ? (
            <span className="tiny muted" title="Messages envoyés aujourd’hui">
              {usage.messagesUsed}/{usage.messagesPerDay}
            </span>
          ) : null}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              // La nouvelle page doit utiliser un nouveau fil, sinon le message
              // suivant partirait dans l'ancienne conversation.
              session.current = newSession();
              setMessages([]);
              setNotes([]);
              setStep('');
            }}
            title="Commencer une nouvelle page"
          >
            + Nouvelle page
          </button>
        </div>
      </div>

      {messages.length === 0 ? (
        <div className="empty">
          <p style={{ marginTop: 0 }}>
            <strong>Page blanche.</strong> Dis à Monco ce que tu veux coder : il écrit les fichiers,
            puis il note ce qui reste à faire.
          </p>
        </div>
      ) : null}

      <div className="thread" ref={logRef}>
        {messages.map((bubble, index) => {
          const streaming = sending && index === messages.length - 1;
          return (
            <div key={`${index}-${bubble.role}`} className="bubble-wrap">
              <div
                className={`bubble ${bubble.role}`}
                aria-live={bubble.role === 'assistant' ? 'polite' : undefined}
              >
                {bubble.role === 'assistant' && !bubble.content ? (
                  <span className="thinking">
                    <span className="dot" aria-hidden="true" />
                    Monco écrit…
                  </span>
                ) : (
                  <>
                    <BubbleBody content={bubble.content} />
                    {streaming ? <span className="caret" aria-hidden="true" /> : null}
                  </>
                )}
              </div>
              {streaming && step ? (
                <p className="step" role="status">
                  <span className="dot" aria-hidden="true" />
                  {step}
                </p>
              ) : null}
              {bubble.failed ? (
                <button type="button" className="btn btn-sm btn-pen retry" onClick={() => retry(index)}>
                  Réessayer
                </button>
              ) : null}
            </div>
          );
        })}
      </div>

      {notes.length > 0 ? (
        <div className="stack" style={{ gap: 8 }}>
          {notes.map((note) => (
            <div key={note.id} className={`notice ${note.kind === 'pen' ? '' : note.kind}`}>
              <span aria-hidden="true">{note.kind === 'pen' ? '✎' : '·'}</span>
              <span>{note.text}</span>
            </div>
          ))}
        </div>
      ) : null}

      {files.length > 0 ? (
        <div className="sheet sheet-pad">
          <div className="spread" style={{ marginBottom: 8 }}>
            <span className="label">Tes fichiers</span>
            <Link href="/code" className="btn btn-sm btn-ghost">
              Ouvrir
            </Link>
          </div>
          <div className="file-strip">
            {files.slice(-6).map((file) => (
              <span key={file} className="file-pill">
                {file}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="chips">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="chip"
            disabled={sending}
            onClick={() => void send(suggestion)}
          >
            {suggestion}
          </button>
        ))}
      </div>

      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label className="sr-only" htmlFor="message">
          Message à Monco
        </label>
        <textarea
          id="message"
          ref={textareaRef}
          rows={1}
          value={input}
          placeholder="Demande à Monco…"
          onChange={onInput}
          onKeyDown={onKeyDown}
        />
        <div className="row">
          <span className="hint">Entrée pour envoyer</span>
          {sending ? (
            <button type="button" className="btn btn-pen" onClick={stop}>
              ■ Arrêter
            </button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={!input.trim()}>
              Envoyer
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
