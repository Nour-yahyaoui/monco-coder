import { BadRequestException, Injectable } from '@nestjs/common';
import { config } from '../config.js';
import { SupabaseService } from '../supabase/supabase.service.js';

export type MemoryRow = { id: number; owner: string; content: string; created: string };
export type TaskRow = {
  id: number;
  owner: string;
  session: string;
  title: string;
  done: string;
  missing: string;
  status: string;
  updated: string;
};
export type MessageRow = {
  id: number;
  owner: string;
  session: string;
  role: string;
  content: string;
  created: string;
};
export type SettingsRow = { id: number; owner: string; model: string; updated: string };

@Injectable()
export class DataService {
  constructor(private readonly db: SupabaseService) {}

  async memory(owner: string): Promise<MemoryRow[]> {
    return this.db.request<MemoryRow[]>(
      `coder_memory?owner=${SupabaseService.eq(owner)}&select=*&order=created.desc&limit=200`,
    );
  }

  async tasks(owner: string): Promise<TaskRow[]> {
    return this.db.request<TaskRow[]>(
      `coder_tasks?owner=${SupabaseService.eq(owner)}&select=*&order=updated.desc&limit=200`,
    );
  }

  async messages(owner: string, session: string): Promise<MessageRow[]> {
    return this.db.request<MessageRow[]>(
      `coder_messages?owner=${SupabaseService.eq(owner)}&session=${SupabaseService.eq(session)}&select=*&order=id.asc&limit=200`,
    );
  }

  async addMemory(owner: string, content: string): Promise<void> {
    const text = String(content || '').trim();
    if (!text) throw new BadRequestException('Souvenir vide.');
    if (text.length > 1000) throw new BadRequestException('Souvenir trop long.');
    const count = await this.db.count(`coder_memory?owner=${SupabaseService.eq(owner)}`);
    if (count >= config.quota.memoryPerUser) {
      throw new BadRequestException(`Quota atteint : ${config.quota.memoryPerUser} souvenirs.`);
    }
    await this.db.insertIgnore('coder_memory', [
      { owner, content: text, created: new Date().toISOString() },
    ]);
  }

  async forget(owner: string, id: number): Promise<void> {
    await this.db.remove(
      'coder_memory',
      `owner=${SupabaseService.eq(owner)}&id=${SupabaseService.eq(String(id))}`,
    );
  }

  async logTask(
    owner: string,
    session: string,
    title: string,
    done: boolean,
    missing: string,
  ): Promise<void> {
    await this.db.insert('coder_tasks', [
      {
        owner,
        session,
        title: String(title || '').slice(0, 200),
        done: done ? 'true' : 'false',
        missing: String(missing || '').slice(0, 1000),
        status: done ? 'termine' : 'en_cours',
        updated: new Date().toISOString(),
      },
    ]);
  }

  async addMessages(
    owner: string,
    session: string,
    rows: { role: string; content: string }[],
  ): Promise<void> {
    const created = new Date().toISOString();
    await this.db.insert(
      'coder_messages',
      rows.map((r) => ({ owner, session, role: r.role, content: r.content, created })),
    );
  }

  async getModel(owner: string): Promise<string> {
    const rows = await this.db.request<SettingsRow[]>(
      `coder_settings?owner=${SupabaseService.eq(owner)}&select=model&limit=1`,
    );
    return rows && rows[0] && rows[0].model ? rows[0].model : config.nvidiaModel;
  }

  async setModel(owner: string, model: string): Promise<void> {
    await this.db.upsert(
      'coder_settings',
      [{ owner, model, updated: new Date().toISOString() }],
      'owner',
    );
  }
}
