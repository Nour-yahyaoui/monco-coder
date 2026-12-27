/**
 * Accès à l'API Monco Coder depuis le navigateur.
 * Tout passe par la passerelle Next.js : le secret interne reste serveur.
 */

export type ChatEvent =
  | { type: 'delta'; text: string }
  | { type: 'step'; label: string }
  | { type: 'code'; path: string; content: string }
  | { type: 'task'; title: string; done: boolean; missing: string }
  | { type: 'memory'; content: string }
  | { type: 'warn'; message: string }
  | { type: 'done'; reply: string; used: string[] }
  | { type: 'error'; error: string };

export type MemoryItem = { id: number; content: string; created: string };
export type TaskItem = {
  id: number;
  session: string;
  title: string;
  done: string;
  missing: string;
  status: string;
  updated: string;
};
export type MessageItem = { id?: number; role: string; content: string; created?: string };
export type Profile = {
  id: string;
  email: string;
  name: string;
  picture: string | null;
};
export type Workspace = {
  user: Profile;
  memory: MemoryItem[];
  tasks: TaskItem[];
  files: string[];
};

const errorMessage = async (res: Response): Promise<string> => {
  try {
    const data = await res.json();
    return String(data?.error || data?.message || `Erreur ${res.status}`);
  } catch {
    return `Erreur ${res.status}`;
  }
};

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`/api/coder${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(await errorMessage(res));
  return (await res.json()) as T;
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/coder${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await errorMessage(res));
  return (await res.json()) as T;
}

/** Sauvegarde d'un fichier modifié par l'élève. */
export const saveFile = (path: string, content: string) =>
  apiPost<{ path: string; bytes: number }>('/file', { path, content });

/** Lit le flux NDJSON du chat et renvoie chaque événement au fur et à mesure. */
export async function streamChat(
  message: string,
  session: string,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch('/api/coder/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, session }),
    signal,
  });
  if (!res.ok) throw new Error(await errorMessage(res));
  if (!res.body) throw new Error('Flux indisponible.');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        onEvent(JSON.parse(line) as ChatEvent);
      } catch {
        /* ligne incomplète : ignorée */
      }
    }
  }
  if (buffer.trim()) {
    try {
      onEvent(JSON.parse(buffer) as ChatEvent);
    } catch {
      /* fin de flux incomplète */
    }
  }
}
