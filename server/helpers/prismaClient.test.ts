// @vitest-environment node
import { describe, it, expect, afterAll } from 'vitest';
import { createTestDb } from '../test/createTestApp';
import { SQLITE_MAX_BIND_VALUES } from './prismaClient';

// 読むだけなので共有の test.db でよい
const db = createTestDb();

afterAll(() => db.$disconnect());

describe('SQLITE_MAX_BIND_VALUES', () => {
  // 実際の上限より大きい値を伝えると、分割されずに SQLite のエラーで落ちる
  it('同梱の SQLite の実際の上限と同じ', async () => {
    const rows = await db.$queryRaw<{ compile_options: string }[]>`PRAGMA compile_options`;

    expect(rows.map((r) => r.compile_options)).toContain(
      `MAX_VARIABLE_NUMBER=${SQLITE_MAX_BIND_VALUES}`
    );
  });
});
