// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { archiveImagesToCbz } from '../storage/cbzArchiver';
import { buildPsdBuffer } from '../../test/fixtures/psdFixtures';
import { resetRenderedImageStoreForTest } from '../renderedImage/renderedImageStore';
import { DIFF_DECODE_CONCURRENCY, DIFF_WORK_SIZE } from './diffGroupConstants';
import { decodePageToWorkImage, loadPageBuffers } from './loadPageBuffers';
import type { DiffFamily, FamilyMember } from './resolveFamily';
import type { FamilyPage } from './types';

function familyMember(overrides: Partial<FamilyMember> = {}): FamilyMember {
  return {
    contentId: 1,
    memberIndex: 0,
    contentTypeId: 'cg',
    path: 'contents/other/1',
    maturityRatingId: null,
    updatedAt: new Date(),
    ...overrides
  };
}

function familyPage(overrides: Partial<FamilyPage> = {}): FamilyPage {
  return {
    contentId: 1,
    fileIndex: 0,
    entryIndex: 0,
    memberIndex: 0,
    pHash64: '0f0f0f0f0f0f0f0f',
    pHash256: '0f'.repeat(32),
    width: 100,
    height: 100,
    filePath: 'content.cbz',
    fileName: null,
    ...overrides
  };
}

function oneMemberFamily(member: FamilyMember = familyMember()): DiffFamily {
  return { rootId: member.contentId, members: [member] };
}

describe('loadPageBuffers', () => {
  it('候補ページ（indices）だけをデコードする', async () => {
    const pages = [
      familyPage({ entryIndex: 0 }),
      familyPage({ entryIndex: 1 }),
      familyPage({ entryIndex: 2 })
    ];
    const decodePage = vi.fn(async () => new Uint8Array(4).fill(1));
    const containerPathOf = vi.fn(() => '/abs/content.cbz');

    const buffers = await loadPageBuffers(pages, new Set([0, 2]), oneMemberFamily(), {
      decodePage,
      containerPathOf
    });

    expect([...buffers.keys()].sort()).toEqual([0, 2]);
    expect(decodePage).toHaveBeenCalledTimes(2);
  });

  it('デコードに失敗した 1 枚は Map に入らず、他は動く（throw しない）', async () => {
    const pages = [
      familyPage({ entryIndex: 0 }),
      familyPage({ entryIndex: 1 }),
      familyPage({ entryIndex: 2 })
    ];
    const decodePage = vi.fn(async (page: FamilyPage) => {
      if (page.entryIndex === 1) throw new Error('decode boom');
      return new Uint8Array(4).fill(page.entryIndex ?? 0);
    });
    const containerPathOf = () => '/abs/content.cbz';

    await expect(
      loadPageBuffers(pages, new Set([0, 1, 2]), oneMemberFamily(), {
        decodePage,
        containerPathOf
      })
    ).resolves.not.toThrow();

    const buffers = await loadPageBuffers(pages, new Set([0, 1, 2]), oneMemberFamily(), {
      decodePage,
      containerPathOf
    });
    expect([...buffers.keys()].sort()).toEqual([0, 2]);
  });

  it('containerPathOf が null を返すページはデコードしない', async () => {
    const pages = [familyPage({ entryIndex: 0 }), familyPage({ entryIndex: 1 })];
    const decodePage = vi.fn(async () => new Uint8Array(4));
    const containerPathOf = (page: FamilyPage) =>
      page.entryIndex === 0 ? null : '/abs/content.cbz';

    const buffers = await loadPageBuffers(pages, new Set([0, 1]), oneMemberFamily(), {
      decodePage,
      containerPathOf
    });

    expect(buffers.has(0)).toBe(false);
    expect(buffers.has(1)).toBe(true);
    expect(decodePage).toHaveBeenCalledTimes(1);
  });

  it('コンテナが PDF（拡張子）のページはデコードしない', async () => {
    const pages = [familyPage({ entryIndex: 0 })];
    const decodePage = vi.fn(async () => new Uint8Array(4));
    const containerPathOf = () => '/abs/content.PDF'; // 大文字混在でも拾う

    const buffers = await loadPageBuffers(pages, new Set([0]), oneMemberFamily(), {
      decodePage,
      containerPathOf
    });

    expect(buffers.size).toBe(0);
    expect(decodePage).not.toHaveBeenCalled();
  });

  it('家族に属さない contentId のページはスキップする', async () => {
    const pages = [familyPage({ contentId: 999, entryIndex: 0 })];
    const decodePage = vi.fn(async () => new Uint8Array(4));
    const containerPathOf = () => '/abs/content.cbz';

    const buffers = await loadPageBuffers(pages, new Set([0]), oneMemberFamily(), {
      decodePage,
      containerPathOf
    });

    expect(buffers.size).toBe(0);
    expect(decodePage).not.toHaveBeenCalled();
  });

  it('並列は DIFF_DECODE_CONCURRENCY を超えない（ワーカープール）', async () => {
    const pageCount = DIFF_DECODE_CONCURRENCY * 3;
    const pages = Array.from({ length: pageCount }, (_, i) => familyPage({ entryIndex: i }));
    const indices = new Set(pages.map((_, i) => i));

    let inFlight = 0;
    let maxInFlight = 0;
    const decodePage = vi.fn(async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight--;
      return new Uint8Array(4);
    });
    const containerPathOf = () => '/abs/content.cbz';

    const buffers = await loadPageBuffers(pages, indices, oneMemberFamily(), {
      decodePage,
      containerPathOf
    });

    expect(buffers.size).toBe(pageCount);
    expect(maxInFlight).toBeLessThanOrEqual(DIFF_DECODE_CONCURRENCY);
    // ワーカーが複数走っていること自体も確認する（直列だと 1 のまま）
    expect(maxInFlight).toBeGreaterThan(1);
  });
});

describe('decodePageToWorkImage（既定デコーダ、実ファイル）', () => {
  let dataDir: string;

  function makeSolidJpeg(size: number, v: number): Promise<Buffer> {
    return sharp(Buffer.alloc(size * size * 3, v), {
      raw: { width: size, height: size, channels: 3 }
    })
      .jpeg()
      .toBuffer();
  }

  it('image 種別（entryIndex null）はコンテナファイル自体を読む', async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-loadpagebuffers-'));
    try {
      const dir = path.join(dataDir, 'contents/other/1');
      fs.mkdirSync(dir, { recursive: true });
      const jpeg = await makeSolidJpeg(64, 128);
      fs.writeFileSync(path.join(dir, 'page1.jpg'), jpeg);

      const page = familyPage({ entryIndex: null, fileIndex: 0 });
      const member = familyMember();
      const raw = await decodePageToWorkImage(page, member, path.join(dir, 'page1.jpg'));

      expect(raw.length).toBe(DIFF_WORK_SIZE * DIFF_WORK_SIZE);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('image 種別（entryIndex null）で psd も読める（描画マスタ経由）', async () => {
    resetRenderedImageStoreForTest();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-loadpagebuffers-psd-'));
    try {
      const dir = path.join(dataDir, 'contents/other/3');
      fs.mkdirSync(dir, { recursive: true });
      const psd = buildPsdBuffer({ width: 32, height: 24 });
      fs.writeFileSync(path.join(dir, 'page1.psd'), psd);

      const page = familyPage({ entryIndex: null, fileIndex: 0 });
      const member = familyMember();
      const raw = await decodePageToWorkImage(page, member, path.join(dir, 'page1.psd'));

      expect(raw.length).toBe(DIFF_WORK_SIZE * DIFF_WORK_SIZE);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('cbz エントリ（entryIndex あり）は readCbzPage でランダムアクセスする', async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-loadpagebuffers-'));
    try {
      const dir = path.join(dataDir, 'contents/other/2');
      fs.mkdirSync(dir, { recursive: true });
      const jpegA = await makeSolidJpeg(64, 10);
      const jpegB = await makeSolidJpeg(64, 200);
      const tmpA = path.join(dataDir, 'a.jpg');
      const tmpB = path.join(dataDir, 'b.jpg');
      fs.writeFileSync(tmpA, jpegA);
      fs.writeFileSync(tmpB, jpegB);
      await archiveImagesToCbz(
        dir,
        [
          { path: tmpA, originalName: '1.jpg' },
          { path: tmpB, originalName: '2.jpg' }
        ],
        'content.cbz'
      );

      const page = familyPage({ entryIndex: 1, fileIndex: 0 });
      const member = familyMember({ contentId: 2 });
      const raw = await decodePageToWorkImage(page, member, path.join(dir, 'content.cbz'));

      expect(raw.length).toBe(DIFF_WORK_SIZE * DIFF_WORK_SIZE);
      // entryIndex=1（2.jpg・明るい面）を読めていること: 全画素が高輝度側であることで確認
      const avg = raw.reduce((sum, v) => sum + v, 0) / raw.length;
      expect(avg).toBeGreaterThan(150);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
