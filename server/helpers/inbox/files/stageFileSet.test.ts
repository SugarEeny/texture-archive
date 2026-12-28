// @vitest-environment node
/**
 * `stageFileSet`（採録の作品ファイルを作品の staging スロットへ置く）の結合テスト。
 *
 * collectedFileSet / content を作る・消すため専用 numbered DB（test176）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../../test/createTestApp';
import { stageFileSet, stagingSlotDir, markerFilePath } from './stageFileSet';
import { fileSetDir } from './fileSetPaths';

const db = createTestDb('test176.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stage-fileset-'));

const COLLECTED_AT = '2026-09-23T00:00:00.000Z';
const sha = (seed: string): string => seed.repeat(64).slice(0, 64);

let platformId = 0;
let collectedSeq = 0;
let contentSeq = 0;

async function createCollected(): Promise<number> {
  collectedSeq += 1;
  const externalId = `SF-${collectedSeq}`;
  const row = await db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ title: `採録-${externalId}`, creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date(COLLECTED_AT)
    },
    select: { id: true }
  });
  return row.id;
}

async function createContent(
  contentTypeId: string,
  over: Partial<{ deletedAt: Date }> = {}
): Promise<number> {
  contentSeq += 1;
  const row = await db.content.create({
    data: { title: `作品-${contentSeq}`, contentTypeId, ...over },
    select: { id: true }
  });
  return row.id;
}

/** 完了済みの束（CollectedFileSet）を DB とディスクの両方に直接用意する */
async function createCompleteSet(
  collectedId: number,
  kind: 'images' | 'text' | 'audio' | 'video' | 'other',
  fileNames: string[]
): Promise<number> {
  const items = fileNames.map(() => ({ bytes: 10, sha256: sha('x') }));
  const set = await db.collectedFileSet.create({
    data: {
      collectedId,
      state: 'complete',
      kind,
      manifest: JSON.stringify(items),
      fileCount: fileNames.length,
      totalBytes: BigInt(10 * fileNames.length),
      collectedAt: new Date(COLLECTED_AT),
      completedAt: new Date(COLLECTED_AT)
    },
    select: { id: true }
  });
  const dir = fileSetDir(dataDir, set.id);
  fs.mkdirSync(dir, { recursive: true });
  for (const name of fileNames) {
    fs.writeFileSync(path.join(dir, name), `content of ${name}`);
  }
  return set.id;
}

beforeEach(async () => {
  // collectedMetadata の cascade で collectedFileSet も消える
  await db.collectedMetadata.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  const platform = await db.platform.create({ data: { name: 'staging テスト' } });
  platformId = platform.id;
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  for (const [id, name] of [
    ['novel', '小説'],
    ['voice', 'ボイス'],
    ['audio', '音楽'],
    ['video', '動画'],
    ['files', 'その他ファイル']
  ]) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('stageFileSet', () => {
  it('画像束を漫画の作品へ置くと、スロットへハードリンクされ印ファイルに記録される', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'images', ['0001.png', '0002.png']);
    const contentId = await createContent('manga');

    const result = await stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 0 });

    expect(result).toEqual({ staged: 2, alreadyImported: false });
    const slotDir = stagingSlotDir(dataDir, contentId, 0);
    expect(fs.readdirSync(slotDir).sort()).toEqual(['0001.png', '0002.png']);
    // ハードリンクなら束側と同じ inode（stat.ino が一致）
    const srcIno = fs.statSync(path.join(fileSetDir(dataDir, setId), '0001.png')).ino;
    const destIno = fs.statSync(path.join(slotDir, '0001.png')).ino;
    expect(destIno).toBe(srcIno);
    // 印ファイル
    const marker = JSON.parse(
      fs.readFileSync(markerFilePath(dataDir, contentId), 'utf8')
    ) as unknown[];
    expect(marker).toEqual([{ setId, collectedId, slotIndex: 0 }]);
  });

  it('link が EXDEV なら copyFile へ落ちる（inode が異なる）', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'images', ['0001.png']);
    const contentId = await createContent('manga');

    const exdev = () => {
      const err = new Error('cross-device link') as NodeJS.ErrnoException;
      err.code = 'EXDEV';
      return Promise.reject(err);
    };

    const result = await stageFileSet(
      db,
      dataDir,
      { collectedId, setId, contentId, slotIndex: 0 },
      { link: exdev }
    );

    expect(result).toEqual({ staged: 1, alreadyImported: false });
    const slotDir = stagingSlotDir(dataDir, contentId, 0);
    const srcIno = fs.statSync(path.join(fileSetDir(dataDir, setId), '0001.png')).ino;
    const destIno = fs.statSync(path.join(slotDir, '0001.png')).ino;
    expect(destIno).not.toBe(srcIno);
    expect(fs.readFileSync(path.join(slotDir, '0001.png'), 'utf8')).toBe('content of 0001.png');
  });

  it('同じ入力で二度呼んでも同じ結果になる（冪等）', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'images', ['0001.png']);
    const contentId = await createContent('manga');

    const first = await stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 0 });
    const second = await stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 0 });

    expect(first).toEqual({ staged: 1, alreadyImported: false });
    expect(second).toEqual({ staged: 1, alreadyImported: false });
    const slotDir = stagingSlotDir(dataDir, contentId, 0);
    expect(fs.readdirSync(slotDir)).toEqual(['0001.png']);
    const marker = JSON.parse(
      fs.readFileSync(markerFilePath(dataDir, contentId), 'utf8')
    ) as unknown[];
    expect(marker).toEqual([{ setId, collectedId, slotIndex: 0 }]);
  });

  it('印の無いスロットに手元ファイルが既にあれば 409 で、何も置かない', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'images', ['0001.png']);
    const contentId = await createContent('manga');
    const slotDir = stagingSlotDir(dataDir, contentId, 0);
    fs.mkdirSync(slotDir, { recursive: true });
    fs.writeFileSync(path.join(slotDir, 'manual-upload.png'), 'manual');

    await expect(
      stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 0 })
    ).rejects.toMatchObject({ status: 409 });

    expect(fs.readdirSync(slotDir)).toEqual(['manual-upload.png']);
    expect(fs.existsSync(markerFilePath(dataDir, contentId))).toBe(false);
  });

  it('setId が今の完了済み束と一致しなければ 409', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'images', ['0001.png']);
    const contentId = await createContent('manga');

    await expect(
      stageFileSet(db, dataDir, { collectedId, setId: setId + 999, contentId, slotIndex: 0 })
    ).rejects.toMatchObject({ status: 409 });
  });

  it('取り込み済み（importedContentId が無い/別の作品）の束は 409', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'images', ['0001.png']);
    await db.collectedFileSet.update({
      where: { id: setId },
      data: { importedAt: new Date(), importedContentId: null }
    });
    const contentId = await createContent('manga');

    await expect(
      stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 0 })
    ).rejects.toMatchObject({ status: 409 });
  });

  it('取り込み済みでも importedContentId が別の作品なら 409（同じ作品だけ特別扱い）', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'images', ['0001.png']);
    const importedContentId = await createContent('manga');
    await db.collectedFileSet.update({
      where: { id: setId },
      data: { importedAt: new Date(), importedContentId }
    });
    const otherContentId = await createContent('manga');

    await expect(
      stageFileSet(db, dataDir, { collectedId, setId, contentId: otherContentId, slotIndex: 0 })
    ).rejects.toMatchObject({ status: 409 });
  });

  it('同じ作品へ既に取り込み済み（importedContentId === contentId）なら成功で staged:0・alreadyImported:true（何も置かない）', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'images', ['0001.png']);
    const contentId = await createContent('manga');
    await db.collectedFileSet.update({
      where: { id: setId },
      data: { importedAt: new Date(), importedContentId: contentId }
    });

    const result = await stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 0 });

    expect(result).toEqual({ staged: 0, alreadyImported: true });
    // 何も置いていない（スロットも印ファイルも作らない）
    expect(fs.existsSync(stagingSlotDir(dataDir, contentId, 0))).toBe(false);
    expect(fs.existsSync(markerFilePath(dataDir, contentId))).toBe(false);
  });

  it('作品が無い / 論理削除済みなら 404', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'images', ['0001.png']);
    const deletedContentId = await createContent('manga', { deletedAt: new Date() });

    await expect(
      stageFileSet(db, dataDir, { collectedId, setId, contentId: 999999, slotIndex: 0 })
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      stageFileSet(db, dataDir, { collectedId, setId, contentId: deletedContentId, slotIndex: 0 })
    ).rejects.toMatchObject({ status: 404 });
  });

  it('採録が無ければ 404', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'images', ['0001.png']);
    const contentId = await createContent('manga');

    await expect(
      stageFileSet(db, dataDir, { collectedId: 999999, setId, contentId, slotIndex: 0 })
    ).rejects.toMatchObject({ status: 404 });
  });

  it('text 束は小説へ置ける', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'text', ['0001.txt']);
    const contentId = await createContent('novel');

    const result = await stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 0 });

    expect(result).toEqual({ staged: 1, alreadyImported: false });
  });

  it('text 束を漫画へ置こうとすると 400', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'text', ['0001.txt']);
    const contentId = await createContent('manga');

    await expect(
      stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 0 })
    ).rejects.toMatchObject({ status: 400 });
  });

  it('images 束を小説へ置こうとすると 400', async () => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, 'images', ['0001.png']);
    const contentId = await createContent('novel');

    await expect(
      stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 0 })
    ).rejects.toMatchObject({ status: 400 });
  });

  it.each([
    ['audio', 'voice'],
    ['audio', 'audio'],
    ['video', 'video'],
    ['other', 'files']
  ] as const)('%s 束は %s の作品へ置ける', async (kind, contentTypeId) => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, kind, ['0001.bin']);
    const contentId = await createContent(contentTypeId);

    const result = await stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 0 });

    expect(result).toEqual({ staged: 1, alreadyImported: false });
  });

  it.each([
    ['audio', 'images'],
    ['audio', 'video'],
    ['video', 'audio'],
    ['other', 'manga'],
    ['images', 'voice'],
    ['images', 'files']
  ] as const)('%s 束を %s 系の作品へ置こうとすると 400', async (kind, contentTypeId) => {
    const collectedId = await createCollected();
    const setId = await createCompleteSet(collectedId, kind, ['0001.bin']);
    const contentTypeForContent = contentTypeId === 'images' ? 'manga' : contentTypeId;
    const contentId = await createContent(contentTypeForContent);

    await expect(
      stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 0 })
    ).rejects.toMatchObject({ status: 400 });
  });

  describe('差分スロット（slotIndex > 0）は送られた contentTypeId で照合する', () => {
    it('本体が画像の作品でも、差分スロットへ voice の contentTypeId で audio の束を置ける', async () => {
      const collectedId = await createCollected();
      const setId = await createCompleteSet(collectedId, 'audio', ['0001.wav']);
      const contentId = await createContent('manga');

      const result = await stageFileSet(db, dataDir, {
        collectedId,
        setId,
        contentId,
        slotIndex: 1,
        contentTypeId: 'voice'
      });

      expect(result).toEqual({ staged: 1, alreadyImported: false });
      expect(fs.existsSync(path.join(stagingSlotDir(dataDir, contentId, 1), '0001.wav'))).toBe(
        true
      );
    });

    it('差分スロットで contentTypeId が無ければ 400', async () => {
      const collectedId = await createCollected();
      const setId = await createCompleteSet(collectedId, 'audio', ['0001.wav']);
      const contentId = await createContent('manga');

      await expect(
        stageFileSet(db, dataDir, { collectedId, setId, contentId, slotIndex: 1 })
      ).rejects.toMatchObject({ status: 400 });
    });

    it('束の kind と合わない contentTypeId は 400（本体の作品形式が合っていても通さない）', async () => {
      const collectedId = await createCollected();
      const setId = await createCompleteSet(collectedId, 'audio', ['0001.wav']);
      const contentId = await createContent('voice');

      await expect(
        stageFileSet(db, dataDir, {
          collectedId,
          setId,
          contentId,
          slotIndex: 1,
          contentTypeId: 'manga'
        })
      ).rejects.toMatchObject({ status: 400 });
    });

    it('実在しない contentTypeId は 400', async () => {
      const collectedId = await createCollected();
      const setId = await createCompleteSet(collectedId, 'audio', ['0001.wav']);
      const contentId = await createContent('manga');

      await expect(
        stageFileSet(db, dataDir, {
          collectedId,
          setId,
          contentId,
          slotIndex: 1,
          contentTypeId: 'no-such-type'
        })
      ).rejects.toMatchObject({ status: 400 });
    });

    it('本体スロット（slotIndex 0）は今までどおり DB の作品形式で照合し、contentTypeId は使わない', async () => {
      const collectedId = await createCollected();
      const setId = await createCompleteSet(collectedId, 'audio', ['0001.wav']);
      const imageContent = await createContent('manga');

      // 来た contentTypeId（voice）が合っていても、本体は DB の manga と照合されて 400
      await expect(
        stageFileSet(db, dataDir, {
          collectedId,
          setId,
          contentId: imageContent,
          slotIndex: 0,
          contentTypeId: 'voice'
        })
      ).rejects.toMatchObject({ status: 400 });

      // 逆に、来た contentTypeId が合っていなくても、DB の作品形式が合っていれば通る
      const voiceContent = await createContent('voice');
      const result = await stageFileSet(db, dataDir, {
        collectedId,
        setId,
        contentId: voiceContent,
        slotIndex: 0,
        contentTypeId: 'manga'
      });
      expect(result.staged).toBe(1);
    });
  });
});
