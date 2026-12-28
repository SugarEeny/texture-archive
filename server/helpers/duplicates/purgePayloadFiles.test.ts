// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { purgePayloadFiles } from './purgePayloadFiles';

let dataDir: string;
const CONTENT_PATH = 'contents/purchase/1/42';

const abs = (...parts: string[]): string => path.join(dataDir, CONTENT_PATH, ...parts);

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-purge-payload-'));
  fs.mkdirSync(abs('.meta'), { recursive: true });
  fs.writeFileSync(abs('.meta', 'thumbnail.webp'), 'thumb');
  fs.writeFileSync(abs('book.cbz'), 'payload');
  fs.mkdirSync(abs('.frame-thumbs'), { recursive: true });
  fs.writeFileSync(abs('.frame-thumbs', '0_1000_1.webp'), 'frame');
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('purgePayloadFiles', () => {
  it('実体は消す', async () => {
    await purgePayloadFiles(dataDir, CONTENT_PATH, 42);
    expect(fs.existsSync(abs('book.cbz'))).toBe(false);
  });

  it('サムネイルは残す', async () => {
    // 借り手も一覧に出るので、その作品自身の表紙は要る。
    // DLsite 版と FANZA 版で表紙が違うことは普通にある
    await purgePayloadFiles(dataDir, CONTENT_PATH, 42);
    expect(fs.existsSync(abs('.meta', 'thumbnail.webp'))).toBe(true);
  });

  it('描画マスタ（.meta/rendered）は実体から作ったものなので消す', async () => {
    fs.mkdirSync(abs('.meta', 'rendered', 'abc', 'stamp'), { recursive: true });
    fs.writeFileSync(abs('.meta', 'rendered', 'abc', 'stamp', 'composite.webp'), 'master');

    await purgePayloadFiles(dataDir, CONTENT_PATH, 42);

    expect(fs.existsSync(abs('.meta', 'rendered'))).toBe(false);
    expect(fs.existsSync(abs('.meta', 'thumbnail.webp'))).toBe(true);
  });

  it('実体由来のキャッシュは消す', async () => {
    // フレームサムネは実体から作ったものなので、実体が無くなれば無意味
    await purgePayloadFiles(dataDir, CONTENT_PATH, 42);
    expect(fs.existsSync(abs('.frame-thumbs'))).toBe(false);
  });

  it('ディレクトリ自体は残す（.meta があるため）', async () => {
    await purgePayloadFiles(dataDir, CONTENT_PATH, 42);
    expect(fs.existsSync(path.join(dataDir, CONTENT_PATH))).toBe(true);
  });

  it('path が無ければ何もしない', async () => {
    await expect(purgePayloadFiles(dataDir, null, 42)).resolves.toBeUndefined();
  });

  it('ディレクトリが無くても落ちない', async () => {
    await expect(purgePayloadFiles(dataDir, 'contents/nowhere/1', 42)).resolves.toBeUndefined();
  });

  it('二度呼んでも落ちない（冪等）', async () => {
    await purgePayloadFiles(dataDir, CONTENT_PATH, 42);
    await expect(purgePayloadFiles(dataDir, CONTENT_PATH, 42)).resolves.toBeUndefined();
    expect(fs.existsSync(abs('.meta', 'thumbnail.webp'))).toBe(true);
  });
});
