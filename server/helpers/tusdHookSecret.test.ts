// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { loadTusdHookSecret, TUSD_HOOK_SECRET_FILE } from './tusdHookSecret';

let dataDir: string;
const secretFile = () => path.join(dataDir, TUSD_HOOK_SECRET_FILE);

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-tusd-secret-'));
});

afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('loadTusdHookSecret（本番）', () => {
  const prod = { NODE_ENV: 'production' };

  // tusd のコンテナは同じ data/ からこのファイルを読んで hooks-http の URL に載せる。
  // 利用者が .env に何も書かなくても、フックの口が認証付きになるようにするため
  it('環境変数もファイルも無ければ値を作って data/ に保存し、それを使う', () => {
    const result = loadTusdHookSecret(dataDir, prod);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.secret).toMatch(/^[0-9a-f]{64}$/);
    expect(fs.readFileSync(secretFile(), 'utf8')).toBe(result.secret);
    // 認証の鍵なので所有者だけが読める
    expect(fs.statSync(secretFile()).mode & 0o777).toBe(0o600);
  });

  it('2 回目以降は保存した値を使う（再起動で tusd 側とずれない）', () => {
    const first = loadTusdHookSecret(dataDir, prod);
    const second = loadTusdHookSecret(dataDir, prod);

    expect(second).toEqual(first);
  });

  it('環境変数が設定されていればそれを優先し、ファイルは作らない', () => {
    const result = loadTusdHookSecret(dataDir, { ...prod, TUSD_HOOK_SECRET: ' a1B2-c3_d4.e5~ ' });

    expect(result).toEqual({ ok: true, secret: 'a1B2-c3_d4.e5~' });
    expect(fs.existsSync(secretFile())).toBe(false);
  });

  it('ファイルが空なら作り直す', () => {
    fs.writeFileSync(secretFile(), '');

    const result = loadTusdHookSecret(dataDir, prod);

    expect(result.ok).toBe(true);
    if (result.ok) expect(fs.readFileSync(secretFile(), 'utf8')).toBe(result.secret);
  });

  it('ファイルの中身が使えない値なら起動を止め、ファイルは書き換えない（人が置いた値を消さない）', () => {
    fs.writeFileSync(secretFile(), 'abc/def');

    const result = loadTusdHookSecret(dataDir, prod);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(TUSD_HOOK_SECRET_FILE);
    expect(fs.readFileSync(secretFile(), 'utf8')).toBe('abc/def');
  });

  it('保存できなければ起動を止める', () => {
    const result = loadTusdHookSecret(path.join(dataDir, 'missing', 'dir'), prod);

    expect(result.ok).toBe(false);
  });
});

describe('loadTusdHookSecret（開発）', () => {
  it('環境変数が空なら照合を飛ばし、ファイルも作らない（開発用の tusd は環境変数しか読まない）', () => {
    expect(loadTusdHookSecret(dataDir, { NODE_ENV: 'development' })).toEqual({
      ok: true,
      secret: undefined
    });
    expect(loadTusdHookSecret(dataDir, {})).toEqual({ ok: true, secret: undefined });
    expect(fs.existsSync(secretFile())).toBe(false);
  });

  // 値は tusd の hooks-http の URL のパスにそのまま載る。'/' や '?' が入るとフックが
  // 別のパスへ飛び、完了通知が届かなくなる（アップロードが staging へ移らない）
  it.each(['abc/def', 'abc?x=1', 'abc#x', 'a b', 'あいう'])(
    'URL のパスに載せられない文字（%j）を含むと、開発でも起動を止める',
    (value) => {
      const result = loadTusdHookSecret(dataDir, {
        NODE_ENV: 'development',
        TUSD_HOOK_SECRET: value
      });

      expect(result.ok).toBe(false);
    }
  );
});
