'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  apiGet,
  ChatEvent,
  MessageItem,
  streamChat,
  Workspace,
} from '@/lib/api';
import { markdown } from '@/lib/markdown';
import { currentSession, newSession } from '@/lib/session';

type Bubble = { role: 'user' | 'assistant'; content: string };
type Note = { id: number; kind: 'pen' | 'amber' | 'neutral'; text: string };

const SUGGESTIONS = [
  'Crée une calculatrice élégante en HTML, CSS et JS',
  'Explique-moi le tri à bulles avec un code Python',
  'Fais un quiz sur les tableaux',
];

let noteId = 0;

export default function ChatView() {
  const [messages, setMessages] = useState<Bubble[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const session = useRef<string>('');
  const logRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToEnd = useCallback(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, []);

  const loadHistory = useCallback(async () => {
    setStatus('loading');
    try {
      session.current = currentSession();
      const history = await apiGet<MessageItem[]>(`/history?session=${encodeURIComponent(session.current)}`);
      setMessages(history.map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content })));
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    scrollToEnd();
  }, [messages, notes, scrollToEnd]);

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

      setSending(true);
      setInput('');
      setNotes([]);
      setMessages((prev) => [...prev, { role: 'user', content: message }]);
      setMessages((prev) => [...prev, { role: 'assistant', content: '' }]);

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
          updateLast((text) => text + event.text);
          scrollToEnd();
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
          if (event.reply) updateLast(() => event.reply);
        }
        if (event.type === 'error') {
          pushNote('pen', event.error);
          updateLast((text) => text || 'La demande n’a pas pu aboutir.');
        }
      };

      try {
        await streamChat(message, session.current, handle);
      } catch (e) {
        pushNote('pen', (e as Error).message || 'Connexion interrompue.');
        updateLast((text) => text || 'La connexion a été coupée. Réessaie.');
      } finally {
        setSending(false);
        updateLast((text) => text || 'Monco s’est arrêté. Écris « continue » pour reprendre.');
        textareaRef.current?.focus();
      }
    },
    [input, pushNote, refreshFiles, scrollToEnd, sending],
  );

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
      <div className="stack">
        <div className="empty">Chargement de ton cahier…</div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="stack">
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
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="spread">
        <h1 style={{ fontSize: 22 }}>Ton cahier</h1>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            newSession();
            setMessages([]);
            setNotes([]);
          }}
          title="Commencer une nouvelle page"
        >
          + Nouvelle page
        </button>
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
        {messages.map((bubble, index) => (
          <div
            key={`${index}-${bubble.role}`}
            className={`bubble ${bubble.role}`}
            aria-live={bubble.role === 'assistant' ? 'polite' : undefined}
          >
            {bubble.role === 'assistant' && !bubble.content ? (
              <span className="thinking">
                <span className="dot" aria-hidden="true" />
                Monco écrit…
              </span>
            ) : (
              <div dangerouslySetInnerHTML={{ __html: markdown(bubble.content) }} />
            )}
          </div>
        ))}
      </div>

      {notes.map((note) => (
        <div key={note.id} className={`notice ${note.kind === 'pen' ? '' : note.kind}`}>
          <span aria-hidden="true">{note.kind === 'pen' ? '✎' : '·'}</span>
          <span>{note.text}</span>
        </div>
      ))}

      {files.length > 0 ? (
        <div className="sheet sheet-pad">
          <div className="spread" style={{ marginBottom: 8 }}>
            <span className="label">Tes fichiers</span>
            <Link href="/code" className="btn btn-sm btn-ghost">
              Ouvrir
            </Link>
          </div>
          <div className="list">
            {files.slice(-6).map((file) => (
              <div key={file} className="row-item">
                <span className="grow name">{file}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {messages.length === 0 ? (
        <div className="chips">
          {SUGGESTIONS.map((suggestion) => (
            <button key={suggestion} type="button" className="chip" onClick={() => void send(suggestion)}>
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}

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
          disabled={sending}
        />
        <div className="row">
          <span className="hint">Entrée pour envoyer</span>
          <button type="submit" className="btn btn-primary" disabled={sending || !input.trim()}>
            {sending ? 'Envoi…' : 'Envoyer'}
          </button>
        </div>
      </form>
    </div>
  );
}
