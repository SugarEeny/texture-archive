// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { format } from 'node:util';
import { logger } from './logger';

/** console に渡った引数を、実際に出力される文字列へ直して返す */
function printed(spy: { mock: { calls: unknown[][] } }): string {
  return spy.mock.calls.map((args) => format(...args)).join('\n');
}

beforeEach(() => {
  // ロガーは NODE_ENV=test の間は info / warn を出さない
  vi.stubEnv('NODE_ENV', 'production');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('logger', () => {
  // コンテナのログ画面は行ごとに時刻を付けるので、付加情報が折り返すと 1 件が何行にも割れる
  it('info の付加情報が長くても 1 行で出す', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    logger.info('server', 'Server started', {
      port: 7842,
      database: '/app/data/texture-archive.db',
      env: 'production',
      encoders: ['h264_vaapi', 'hevc_vaapi']
    });
    expect(printed(spy)).toMatch(
      /^\[[^\]]+\] \[INFO\] \[server\] Server started \{ port: 7842, database: '\/app\/data\/texture-archive\.db', env: 'production', encoders: \[ 'h264_vaapi', 'hevc_vaapi' \] \}$/
    );
  });

  it('warn の付加情報も 1 行で出し、例外のスタックは残す', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    logger.warn('server', 'long context', { a: 'x'.repeat(60), b: { c: ['y'.repeat(60)] } });
    expect(printed(spy)).not.toContain('\n');

    spy.mockClear();
    logger.warn('server', 'failed', { err: new Error('boom') });
    expect(printed(spy)).toContain('Error: boom');
    expect(printed(spy)).toMatch(/\n\s+at /);
  });

  it('付加情報が無ければ文言だけを出す', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    logger.info('server', 'ready');
    expect(printed(spy)).toMatch(/\[INFO\] \[server\] ready$/);
  });
});
