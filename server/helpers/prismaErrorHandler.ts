import { Prisma } from './prismaClient';
import { HttpError } from './HttpError';

export interface PrismaErrorMessages {
  duplicate?: string;
  notFound?: string;
  fkConflict?: string;
}

export function mapPrismaError(e: unknown, msg: PrismaErrorMessages): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2002' && msg.duplicate) throw new HttpError(409, msg.duplicate);
    if (e.code === 'P2025' && msg.notFound) throw new HttpError(404, msg.notFound);
    if (e.code === 'P2003' && msg.fkConflict) throw new HttpError(409, msg.fkConflict);
  }
  throw e;
}
