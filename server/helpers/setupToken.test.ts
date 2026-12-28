// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  ensureSetupToken,
  readSetupToken,
  verifySetupToken,
  clearSetupToken,
  SETUP_TOKEN_FILE_NAME,
  setupTokenPath
} from './setupToken';

// DB を使わないため専用 numbered DB は不要。ディレクトリはテストごとに使い捨てる
let dataDir: string;

beforeEach(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-setup-token-'));
});

afterEach(async () => {
  await fs.rm(dataDir, { recursive: true, force: true });
});

describe('ensureSetupToken', () => {
  it('base64url のトークンを生成してファイルに書き出す', async () => {
    const token = await ensureSetupToken(dataDir);

    // randomBytes(32) の base64url は 43 文字（パディング無し）
    expect(token).toHaveLength(43);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);

    const raw = await fs.readFile(path.join(dataDir, SETUP_TOKEN_FILE_NAME), 'utf8');
    expect(raw.trim()).toBe(token);
  });

  it('2回目の呼び出しは既存のトークンをそのまま返す', async () => {
    // 再起動のたびにトークンが変わると、起動ログを控えた利用者がセットアップできなくなる
    const first = await ensureSetupToken(dataDir);
    const second = await ensureSetupToken(dataDir);

    expect(second).toBe(first);
  });

  it('トークンファイルのパーミッションは 0600', async () => {
    await ensureSetupToken(dataDir);
    const st = await fs.stat(path.join(dataDir, SETUP_TOKEN_FILE_NAME));

    // rename 直後は umask 由来の 0644 になり得るため、明示 chmod が効いているかを見る
    expect(st.mode & 0o777).toBe(0o600);
  });

  it('dataDir が存在しなくても作成する', async () => {
    const nested = path.join(dataDir, 'not', 'yet');
    const token = await ensureSetupToken(nested);

    expect(token).toHaveLength(43);
    expect(await readSetupToken(nested)).toBe(token);
  });

  it('一時ファイル (.tmp) を残さない', async () => {
    await ensureSetupToken(dataDir);
    const entries = await fs.readdir(dataDir);

    expect(entries).toEqual([SETUP_TOKEN_FILE_NAME]);
  });
});

describe('readSetupToken', () => {
  it('ファイルが無ければ null を返す', async () => {
    expect(await readSetupToken(dataDir)).toBeNull();
  });

  it('末尾に改行があっても trim した値を返す', async () => {
    // 利用者がエディタで開いて保存すると末尾に改行が付くことがある
    await fs.writeFile(setupTokenPath(dataDir), 'abc123\n', 'utf8');

    expect(await readSetupToken(dataDir)).toBe('abc123');
  });

  it('空ファイルは null を返す', async () => {
    await fs.writeFile(setupTokenPath(dataDir), '   \n', 'utf8');

    expect(await readSetupToken(dataDir)).toBeNull();
  });
});

describe('verifySetupToken', () => {
  it('一致すれば true', () => {
    expect(verifySetupToken('abcdef', 'abcdef')).toBe(true);
  });

  it('同じ長さで不一致なら false', () => {
    expect(verifySetupToken('abcdef', 'abcdeg')).toBe(false);
  });

  it('長さが違っても throw せず false を返す', () => {
    // timingSafeEqual は長さ違いで throw する。トークンは固定長なので長さは秘密ではない
    expect(() => verifySetupToken('abcdef', 'abc')).not.toThrow();
    expect(verifySetupToken('abcdef', 'abc')).toBe(false);
    expect(verifySetupToken('abc', 'abcdef')).toBe(false);
  });

  it('空文字は常に false', () => {
    expect(verifySetupToken('', '')).toBe(false);
    expect(verifySetupToken('abc', '')).toBe(false);
  });
});

describe('clearSetupToken', () => {
  it('削除後は readSetupToken が null を返す', async () => {
    await ensureSetupToken(dataDir);
    await clearSetupToken(dataDir);

    expect(await readSetupToken(dataDir)).toBeNull();
  });

  it('ファイルが無くても throw しない（冪等）', async () => {
    await expect(clearSetupToken(dataDir)).resolves.toBeUndefined();
    await expect(clearSetupToken(dataDir)).resolves.toBeUndefined();
  });
});
