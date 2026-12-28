// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { removeIfEmpty, buildContentPath, buildMetaDir, META_DIR_NAME } from './storage';
import type { PrismaClient } from './prismaClient';

function makeTmpDataDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ta-storage-test-'));
}

function makeMockPrisma(content: object | null): PrismaClient {
  return {
    content: {
      findUnique: async () => content
    }
  } as unknown as PrismaClient;
}

function makeTmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ta-test-'));
}

describe('buildContentPath', () => {
  // 作品の種類や持ち主は見ない。種類を後から変えても置き場所の名前と中身が食い違わない
  it.each([
    ['購入（サークル）', { contentPurchase: { publisher: { id: 3 }, author: null } }],
    ['購入（作者）', { contentPurchase: { publisher: null, author: { id: 5 } } }],
    ['サブスク', { contentSubscription: { author: { id: 7 } } }],
    ['SNS', { contentSocialMedia: { author: { id: 8 } } }],
    ['持ち主なし', {}]
  ])('%s の作品も contents/{content.id} を返す', async (_label, detail) => {
    const dataDir = makeTmpDataDir();
    const prisma = makeMockPrisma({ id: 10, parentContentId: null, path: null, ...detail });
    const result = await buildContentPath(10, dataDir, prisma);
    expect(result).toBe(path.join(dataDir, 'contents', '10'));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it('バリアントは親の持ち主によらず自分の id の contents/{variant.id} を返す', async () => {
    const dataDir = makeTmpDataDir();
    const prisma = makeMockPrisma({
      id: 42,
      parentContentId: 5,
      path: null,
      parentContent: { id: 5, contentPurchase: { publisher: { id: 3 } } }
    });
    const result = await buildContentPath(42, dataDir, prisma);
    expect(result).toBe(path.join(dataDir, 'contents', '42'));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it('path がある作品は、統合前の置き方でも既存の path を返す', async () => {
    const dataDir = makeTmpDataDir();
    // 統合前に作った作品の実体は contents/purchase/3/10 に残っていて、動かさない
    const prisma = makeMockPrisma({
      id: 10,
      parentContentId: null,
      path: 'contents/purchase/3/10',
      contentPurchase: { publisher: { id: 9 } }
    });
    const result = await buildContentPath(10, dataDir, prisma);
    expect(result).toBe(path.join(dataDir, 'contents', 'purchase', '3', '10'));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it('コンテンツが見つからない場合はエラーを投げる', async () => {
    const dataDir = makeTmpDataDir();
    const prisma = makeMockPrisma(null);
    await expect(buildContentPath(99, dataDir, prisma)).rejects.toThrow('Content not found: 99');
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
});

describe('buildMetaDir', () => {
  it('basePath/.meta を返す', () => {
    const base = '/data/contents/purchase/3/10';
    expect(buildMetaDir(base)).toBe(path.join(base, '.meta'));
  });

  it('META_DIR_NAME はドット接頭辞（スキャンで自動除外される）', () => {
    expect(META_DIR_NAME.startsWith('.')).toBe(true);
  });
});

describe('removeIfEmpty', () => {
  it('空のディレクトリを削除する', async () => {
    const dir = makeTmpDir();
    await removeIfEmpty(dir);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('ファイルが存在するディレクトリは削除しない', async () => {
    const dir = makeTmpDir();
    fs.writeFileSync(path.join(dir, 'file.txt'), 'hello');
    await removeIfEmpty(dir);
    expect(fs.existsSync(dir)).toBe(true);
    fs.rmSync(dir, { recursive: true });
  });

  it('存在しないディレクトリでもエラーにならない', async () => {
    const dir = path.join(os.tmpdir(), 'ta-test-nonexistent-' + Date.now());
    await expect(removeIfEmpty(dir)).resolves.toBeUndefined();
  });
});
