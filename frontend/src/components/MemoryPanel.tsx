'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost, MemoryItem, TaskItem, Workspace } from '@/lib/api';

export default function MemoryPanel() {
  const [memory, setMemory] = useState<MemoryItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const data = await apiGet<Workspace>('/data');
      setMemory(data.memory || []);
      setTasks(data.tasks || []);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const forget = async (id: number) => {
    setBusy(id);
    try {
      await apiPost('/forget', { id });
      setMemory((prev) => prev.filter((m) => m.id !== id));
    } finally {
      setBusy(null);
    }
  };

  if (status === 'loading') return <div className="empty">Chargement de ton cahier…</div>;

  if (status === 'error') {
    return (
      <div className="notice">
        <span aria-hidden="true">✎</span>
        <div>
          Ta mémoire ne se charge pas.
          <div style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-sm" onClick={() => void load()}>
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
        <h1 style={{ fontSize: 22 }}>Mémoire</h1>
        <span className="label">{memory.length} souvenir{memory.length > 1 ? 's' : ''}</span>
      </div>

      {memory.length === 0 ? (
        <div className="empty">
          <p style={{ marginTop: 0 }}>
            <strong>Rien de retenu pour l’instant.</strong> Monco note ici ce que tu lui dis et qui
            mérite d’être gardé : ton prénom, ta classe, tes préférences.
          </p>
        </div>
      ) : (
        <div className="list">
          {memory.map((item) => (
            <div key={item.id} className="row-item note">
              <span className="grow">{item.content}</span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => void forget(item.id)}
                disabled={busy === item.id}
                aria-label={`Oublier : ${item.content}`}
              >
                {busy === item.id ? '…' : '✕'}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="spread" style={{ marginTop: 6 }}>
        <h2 style={{ fontSize: 20 }}>Tâches</h2>
        <span className="label">{tasks.length} note{tasks.length > 1 ? 's' : ''}</span>
      </div>

      {tasks.length === 0 ? (
        <div className="empty">
          <p style={{ marginTop: 0 }}>Aucune tâche notée. Monco en ajoute quand il avance sur un projet.</p>
        </div>
      ) : (
        <div className="list">
          {tasks.map((task) => {
            const done = task.done === 'true' || task.status === 'termine';
            return (
              <div key={task.id} className="row-item note">
                <span className="grow">
                  <span style={{ display: 'block', fontWeight: 600 }}>{task.title}</span>
                  {task.missing ? (
                    <span className="tiny muted">Reste : {task.missing}</span>
                  ) : null}
                </span>
                <span className={`tag ${done ? 'done' : 'open'}`}>{done ? 'Terminé' : 'En cours'}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
