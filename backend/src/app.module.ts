import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ChatController } from './chat/chat.controller.js';
import { ChatService } from './chat/chat.service.js';
import { DataController } from './data/data.controller.js';
import { DataService } from './data/data.service.js';
import { PreviewController } from './files/files.controller.js';
import { FilesService } from './files/files.service.js';
import { HealthController } from './health/health.controller.js';
import { InternalTokenGuard } from './auth/internal-token.guard.js';
import { InternalTokenService } from './auth/internal-token.service.js';
import { NvidiaService } from './nvidia/nvidia.service.js';
import { QuotaService } from './quota/quota.service.js';
import { SupabaseService } from './supabase/supabase.service.js';
import { SupabaseAuthService } from './supabase/supabase-auth.service.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';

@Module({
  controllers: [HealthController, UsersController, ChatController, DataController, PreviewController],
  providers: [
    SupabaseService,
    SupabaseAuthService,
    InternalTokenService,
    UsersService,
    FilesService,
    DataService,
    QuotaService,
    NvidiaService,
    ChatService,
    // Garde globale : toute route `/api/*` exige une identité signée.
    { provide: APP_GUARD, useClass: InternalTokenGuard },
  ],
})
export class AppModule {}
