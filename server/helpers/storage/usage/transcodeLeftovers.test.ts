// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import {
  isStaleTranscodeDir,
  listTranscodeLeftovers,
  TRANSCODE_STALE_MS
} from './transcodeLeftovers';

describe('isStaleTranscodeDir', () => {
  const now = 1_000_000_000;

  it('アクティブなセッションは、どれだけ古くても孤立にしない', () => {
    // ffmpeg が SIGSTOP で一時停止していると mtime は進まないため、mtime だけでは守れない
    expect(
      isStaleTranscodeDir({
        name: 'key_0_123',
        activeDirs: new Set(['key_0_123']),
        mtimeMs: now - TRANSCODE_STALE_MS * 100,
        now
      })
    ).toBe(false);
  });

  it('非アクティブでも十分に古くなければ孤立にしない', () => {
    expect(
      isStaleTranscodeDir({
        name: 'key_0_123',
        activeDirs: new Set(),
        mtimeMs: now - 1000,
        now
      })
    ).toBe(false);
  });

  it('非アクティブかつ十分に古ければ孤立と判定する', () => {
    expect(
      isStaleTranscodeDir({
        name: 'key_0_123',
        activeDirs: new Set(['other_0_999']),
        mtimeMs: now - TRANSCODE_STALE_MS - 1,
        now
      })
    ).toBe(true);
  });

  it('しきい値ちょうどは孤立とみなす', () => {
    expect(
      isStaleTranscodeDir({
        name: 'key_0_123',
        activeDirs: new Set(),
        mtimeMs: now - TRANSCODE_STALE_MS,
        now
      })
    ).toBe(true);
  });
});

describe('listTranscodeLeftovers', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-transcode-test-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /** .transcode 配下にセッションディレクトリを作り、mtime を過去にずらす */
  function mkSession(name: string, bytes: number, ageMs: number): void {
    const abs = path.join(dir, '.transcode', name);
    fs.mkdirSync(abs, { recursive: true });
    fs.writeFileSync(path.join(abs, 'seg_0.m4s'), Buffer.alloc(bytes));
    const t = new Date(Date.now() - ageMs);
    fs.utimesSync(abs, t, t);
  }

  it('.transcode が存在しなければ空リスト', async () => {
    const result = await listTranscodeLeftovers(dir, new Set());

    expect(result.items).toEqual([]);
  });

  it('古い非アクティブなセッションだけをサイズ付きで返す', async () => {
    mkSession('stale_0_1', 100, TRANSCODE_STALE_MS * 2);
    mkSession('fresh_0_2', 50, 0);
    mkSession('active_0_3', 70, TRANSCODE_STALE_MS * 2);

    const result = await listTranscodeLeftovers(dir, new Set(['active_0_3']));

    expect(result.items).toEqual([{ name: 'stale_0_1', bytes: 100 }]);
  });
});
