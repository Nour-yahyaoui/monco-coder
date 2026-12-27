import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { OWNER_KEY, RequestWithOwner } from './internal-token.guard.js';
import { Owner } from './internal-token.service.js';

/** Injecte l'élève authentifié dans un handler. */
export const CurrentOwner = createParamDecorator((_data: unknown, context: ExecutionContext): Owner => {
  const req = context.switchToHttp().getRequest<RequestWithOwner>();
  return req[OWNER_KEY] as Owner;
});
