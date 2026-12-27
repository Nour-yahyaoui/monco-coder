import { BadRequestException, Injectable } from '@nestjs/common';
import { config } from '../config.js';
import { DataService } from '../data/data.service.js';
import { FilesService, safePath } from '../files/files.service.js';
import { NvidiaService, ChatMessage } from '../nvidia/nvidia.service.js';
import { QuotaService } from '../quota/quota.service.js';

export type ChatEvent =
  | { type: 'delta'; text: string }
  | { type: 'step'; label: string }
  | { type: 'code'; path: string; content: string }
  | { type: 'task'; title: string; done: boolean; missing: string }
  | { type: 'memory'; content: string }
  | { type: 'warn'; message: string }
  | { type: 'done'; reply: string; used: string[] }
  | { type: 'error'; error: string };

@Injectable()
export class ChatService {
  constructor(
    private readonly nvidia: NvidiaService,
    private readonly data: DataService,
    private readonly files: FilesService,
    private readonly quota: QuotaService,
  ) {}

  async run(
    owner: string,
    session: string,
    text: string,
    emit: (event: ChatEvent) => void,
  ): Promise<{ reply: string; used: string[] }> {
    const message = String(text || '').trim();
    if (!message) throw new BadRequestException('Message vide.');
    if (message.length > config.quota.maxMessageChars) {
      throw new BadRequestException(
        `Message trop long (max ${config.quota.maxMessageChars} caractères).`,
      );
    }
    const usedToday = await this.quota.messagesUsedToday(owner);
    if (usedToday >= config.quota.messagesPerDay) {
      throw new BadRequestException(
        `Quota atteint : ${config.quota.messagesPerDay} messages par jour.`,
      );
    }

    const [history, memory, tasks, fileList, model] = await Promise.all([
      this.data.messages(owner, session),
      this.data.memory(owner),
      this.data.tasks(owner),
      this.files.list(owner),
      this.data.getModel(owner),
    ]);

    const system = [
      "You are Monco, a tutor for Tunisian Bac Informatique students. Reply in the student's language (French by default).",
      'You can code only in HTML, CSS, JavaScript and Python. Save durable facts with save_memory.',
      'When you write code, use write_file (never paste code in the chat), then ALWAYS call log_task saying what was built and what is still missing. Be honest: you have not run the code.',
      `MEMORY: ${JSON.stringify(memory.map((m) => m.content))}`,
      `TASKS: ${JSON.stringify(
        tasks.slice(0, 10).map((t) => ({ title: t.title, done: t.done, missing: t.missing, status: t.status })),
      )}`,
      `FILES: ${JSON.stringify(fileList.slice(0, 100))}`,
    ].join('\n');

    const messages: ChatMessage[] = [
      { role: 'system', content: system },
      ...history.slice(-20).map((m) => ({ role: m.role as ChatMessage['role'], content: m.content })),
      { role: 'user', content: message },
    ];

    const used: string[] = [];
    let wrote = false;
    let logged = false;
    let nudged = false;
    let reply = '';

    // L'élève voit ce que fait Monco : pas d'écran figé pendant la réflexion.
    emit({ type: 'step', label: 'Monco prépare sa réponse…' });

    for (let turn = 0; turn < 10; turn++) {
      const result = await this.nvidia.chat(model, messages, (text) => emit({ type: 'delta', text }));
      messages.push({
        role: 'assistant',
        content: result.content || '',
        ...(result.toolCalls.length
          ? {
              tool_calls: result.toolCalls.map((c) => ({
                id: c.id,
                type: 'function' as const,
                function: { name: c.name, arguments: c.arguments },
              })),
            }
          : {}),
      });

      if (!result.toolCalls.length) {
        reply = (result.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
        if (wrote && !logged && !nudged) {
          nudged = true;
          messages.push({ role: 'user', content: 'Call log_task now, then give your answer again.' });
          continue;
        }
        break;
      }

      for (const call of result.toolCalls) {
        let output = '';
        try {
          output = await this.runTool(call.name, call.arguments, owner, session, emit);
          used.push(call.name);
          // On retient ce qui a vraiment réussi : un code écrit doit toujours
          // être suivi d'une tâche notée, sinon la consigne n'est pas tenue.
          if (call.name === 'write_file') wrote = true;
          if (call.name === 'log_task') logged = true;
        } catch (e) {
          // L'outil a échoué (quota, chemin refusé…) : on le dit à l'élève
          // au lieu de laisser croire que tout a fonctionné.
          output = `ERROR: ${(e as Error).message}`;
          emit({ type: 'warn', message: (e as Error).message });
        }
        messages.push({ role: 'tool', tool_call_id: call.id, content: String(output) });
      }
    }

    reply ||= "Je me suis arrêté avant de finir. Écris « continue ».";

    // Filet de sécurité : si Monco a écrit du code sans noter la tâche
    // (budget de tours épuisé, modèle distract), on la note quand même.
    if (wrote && !logged) {
      const title = 'Code écrit — récapitulatif à compléter';
      const missing = 'Monco n’a pas détaillé ce qui reste à faire.';
      await this.data.logTask(owner, session, title, false, missing);
      emit({ type: 'task', title, done: false, missing });
    }

    await this.data.addMessages(owner, session, [
      { role: 'user', content: message },
      { role: 'assistant', content: reply },
    ]);
    return { reply, used };
  }

  private async runTool(
    name: string,
    rawArgs: string,
    owner: string,
    session: string,
    emit: (event: ChatEvent) => void,
  ): Promise<string> {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(rawArgs || '{}');
    } catch {
      throw new Error('Arguments invalides.');
    }

    if (name === 'write_file') {
      const path = safePath(String(args.path || ''));
      const content = String(args.content || '');
      emit({ type: 'step', label: `Monco écrit ${path}…` });
      await this.files.write(owner, path, content);
      emit({ type: 'code', path, content });
      return `Fichier écrit : ${path}`;
    }

    if (name === 'save_memory') {
      const content = String(args.content || '').trim();
      emit({ type: 'step', label: 'Monco note un souvenir…' });
      await this.data.addMemory(owner, content);
      emit({ type: 'memory', content });
      return 'Souvenir enregistré.';
    }

    if (name === 'log_task') {
      const title = String(args.title || '').trim();
      const done = Boolean(args.done);
      const missing = String(args.missing || '');
      emit({ type: 'step', label: 'Monco met la tâche à jour…' });
      await this.data.logTask(owner, session, title, done, missing);
      emit({ type: 'task', title, done, missing });
      return 'Tâche notée.';
    }

    throw new Error(`Outil inconnu : ${name}`);
  }
}
