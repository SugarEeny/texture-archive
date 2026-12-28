// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'path';
import os from 'os';
import fs from 'fs';
import type { PrismaClient } from './prismaClient';

// 作品フォルダの解決は DB が要るので差し替え、実ファイルは tmp dir で確かめる
const state = vi.hoisted(() => ({ contentPath: '' }));
vi.mock('./storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./storage')>()),
  buildContentPath: vi.fn(async () => state.contentPath)
}));

import { findContentThumbnailFile } from './contentThumbnailFile';
import { buildMetaDir } from './storage';

const db = {} as PrismaClient;

describe('findContentThumbnailFile', () => {
  let tmp: string;
  let metaDir: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thumbfile-'));
    state.contentPath = path.join(tmp, 'content');
    metaDir = buildMetaDir(state.contentPath);
    fs.mkdirSync(metaDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('thumbnail.webp があればそれを返す（旧形式より優先）', async () => {
    fs.writeFileSync(path.join(metaDir, 'thumbnail.webp'), 'w');
    fs.writeFileSync(path.join(metaDir, 'thumbnail.jpg'), 'j');
    expect(await findContentThumbnailFile(db, tmp, 1)).toBe(path.join(metaDir, 'thumbnail.webp'));
  });

  it('旧形式（thumbnail.jpg）だけでも返す', async () => {
    fs.writeFileSync(path.join(metaDir, 'thumbnail.jpg'), 'j');
    expect(await findContentThumbnailFile(db, tmp, 1)).toBe(path.join(metaDir, 'thumbnail.jpg'));
  });

  it('サムネイルが無ければ null', async () => {
    fs.writeFileSync(path.join(metaDir, 'other.txt'), 'x');
    expect(await findContentThumbnailFile(db, tmp, 1)).toBeNull();
  });

  it('メタフォルダ自体が無くても null', async () => {
    fs.rmSync(metaDir, { recursive: true });
    expect(await findContentThumbnailFile(db, tmp, 1)).toBeNull();
  });
});
