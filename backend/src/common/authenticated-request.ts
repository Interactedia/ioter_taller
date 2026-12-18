import { Role } from '@prisma/client';
import { Request } from 'express';

export type AuthenticatedUser = {
  userId: string;
  sessionId: string;
  role: Role;
  email: string;
  name: string;
};

export type AuthenticatedRequest = Request & {
  requestId: string;
  user?: AuthenticatedUser;
};
