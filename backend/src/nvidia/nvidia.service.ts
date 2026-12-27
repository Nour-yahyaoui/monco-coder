import { Injectable } from '@nestjs/common';
import { config } from '../config.js';

export type ToolCall = { id: string; name: string; arguments: string };
export type ChatMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
};

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'write_file',
      description:
        "Écrit un fichier du projet (HTML, CSS, JavaScript ou Python). Utilise toujours cette fonction pour livrer du code, jamais pour le coller dans la conversation.",
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Chemin relatif, par exemple "calculatrice/index.html".' },
          content: { type: 'string', description: 'Contenu complet du fichier.' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'save_memory',
      description:
        "Retient un fait durable sur l'élève (son prénom, sa classe, ses préférences). À utiliser seulement pour une information stable.",
      parameters: {
        type: 'object',
        properties: { content: { type: 'string', description: 'Le fait à retenir, en français.' } },
        required: ['content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'log_task',
      description: "Note l'avancement : ce qui est fait et ce qui reste.",
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Titre court de la tâche.' },
          done: { type: 'boolean', description: 'true si la tâche est terminée.' },
          missing: { type: 'string', description: 'Ce qu’il reste à faire, ou chaîne vide.' },
        },
        required: ['title', 'done', 'missing'],
      },
    },
  },
];

/**
 * Client NVIDIA : appel en flux (SSE) vers l'API de chat.
 * Le modèle n'est peut-être pas disponible sous le nom demandé ; on retombe
 * alors sur le modèle par défaut plutôt que d'échouer.
 */
@Injectable()
export class NvidiaService {
  private get key(): string {
    if (!config.nvidiaKey) {
      throw new Error("NVIDIA_API_KEY n'est pas configuré.");
    }
    return config.nvidiaKey;
  }

  async listModels(): Promise<string[]> {
    const r = await fetch(`${config.nvidiaBaseUrl}/models`, {
      headers: { Authorization: `Bearer ${this.key}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return [];
    const data = (await r.json()) as { data?: { id: string }[] };
    return (data.data || []).map((m) => m.id).sort();
  }

  /**
   * Envoie la conversation et relaie les fragments au callback `onDelta`.
   * Renvoie l'accumulation complète (contenu + appels d'outils).
   */
  async chat(
    model: string,
    messages: ChatMessage[],
    onDelta: (text: string) => void,
  ): Promise<{ content: string; toolCalls: ToolCall[] }> {
    const r = await fetch(`${config.nvidiaBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        tools: TOOLS,
        tool_choice: 'auto',
        temperature: 0.3,
        max_tokens: 2048,
        stream: true,
      }),
      signal: AbortSignal.timeout(120000),
    });

    if (!r.ok || !r.body) {
      const detail = await r.text().catch(() => '');
      throw new Error(`NVIDIA ${r.status} : ${detail.slice(0, 200)}`);
    }

    const reader = r.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    const toolCalls = new Map<number, ToolCall>();

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let parsed: {
          choices?: {
            delta?: {
              content?: string;
              tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
            };
          }[];
        };
        try {
          parsed = JSON.parse(payload);
        } catch {
          continue;
        }
        const delta = parsed.choices?.[0]?.delta;
        if (!delta) continue;
        if (typeof delta.content === 'string' && delta.content) {
          content += delta.content;
          onDelta(delta.content);
        }
        for (const call of delta.tool_calls || []) {
          const index = call.index ?? 0;
          const current = toolCalls.get(index) || { id: '', name: '', arguments: '' };
          if (call.id) current.id = call.id;
          if (call.function?.name) current.name = call.function.name;
          if (call.function?.arguments) current.arguments += call.function.arguments;
          toolCalls.set(index, current);
        }
      }
    }

    return { content, toolCalls: [...toolCalls.values()].filter((c) => c.name) };
  }
}
