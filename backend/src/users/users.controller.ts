import { Controller, Get, Post } from '@nestjs/common';
import { CurrentOwner } from '../auth/current-owner.decorator.js';
import { Owner } from '../auth/internal-token.service.js';
import { UsersService } from './users.service.js';

@Controller('api')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** Profil de l'élève : la ligne est créée au premier passage. */
  @Get('me')
  async me(@CurrentOwner() owner: Owner) {
    const row = await this.users.find(owner.id);
    return {
      id: owner.id,
      email: owner.email,
      name: owner.name,
      picture: owner.picture ?? (row ? row.picture : null),
    };
  }

  @Post('users/sync')
  async sync(@CurrentOwner() owner: Owner) {
    return { id: owner.id, email: owner.email, name: owner.name, picture: owner.picture ?? null };
  }
}
