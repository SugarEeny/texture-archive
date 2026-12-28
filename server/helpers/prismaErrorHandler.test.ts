// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { Prisma } from './prismaClient';
import { mapPrismaError } from './prismaErrorHandler';
import { HttpError } from './HttpError';

function makePrismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('msg', { code, clientVersion: '5.0' });
}

describe('mapPrismaError', () => {
  it('P2002 → 409 duplicate メッセージ', () => {
    expect(() => mapPrismaError(makePrismaError('P2002'), { duplicate: '重複エラー' })).toThrow(
      new HttpError(409, '重複エラー')
    );
  });

  it('P2025 → 404 notFound メッセージ', () => {
    expect(() => mapPrismaError(makePrismaError('P2025'), { notFound: '見つかりません' })).toThrow(
      new HttpError(404, '見つかりません')
    );
  });

  it('P2003 → 409 fkConflict メッセージ', () => {
    expect(() => mapPrismaError(makePrismaError('P2003'), { fkConflict: '使用中です' })).toThrow(
      new HttpError(409, '使用中です')
    );
  });

  it('対応コードがない場合は元のエラーを rethrow', () => {
    const e = makePrismaError('P2002');
    expect(() => mapPrismaError(e, {})).toThrow(e);
  });

  it('非 Prisma エラーは rethrow', () => {
    const e = new Error('other');
    expect(() => mapPrismaError(e, { duplicate: '重複' })).toThrow(e);
  });
});
