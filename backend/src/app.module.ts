import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ChatController } from './chat/chat.controller';
import { ChatService } from './chat/chat.service';
import { DataController } from './data/data.controller';
import { DataService } from './data/data.service';
import { PreviewController } from './files/files.controller';
import { FilesService } from './files/files.service';
import { HealthController } from './health/health.controller';
import { InternalTokenGuard } from './auth/internal-token.guard';
import { InternalTokenService } from './auth/internal-token.service';
import { NvidiaService } from './nvidia/nvidia.service';
import { QuotaService } from './quota/quota.service';
import { SupabaseService } from './supabase/supabase.service';
import { SupabaseAuthService } from './supabase/supabase-auth.service';
import { UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';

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
