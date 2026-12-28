// @vitest-environment node
/**
 * 束（CollectedFileSet）の宣言 → 用意 の結合テスト（実 DB + 一時 dataDir）。
 *
 * collectedFileSet を作る・消すため専用 numbered DB（test170）を使う
 * （@@unique([collectedId, state]) の入れ替えを他テストと並列に走らせると衝突しうる）。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../../test/createTestApp';
import { declareFileSet } from './declareFileSet';
import { fileSetDir } from './fileSetPaths';
import type { CollectedFiles } from './collectedFilesSchema';
import { writeAppSettings, defaultAppSettings } from '../../appSettings';
import { DEFAULT_INBOX_FILES_TOTAL_BYTES as INBOX_TOTAL } from '../../appSettings/schema';

const db = createTestDb('test170.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-declare-fileset-'));

const COLLECTED_AT = '2026-09-23T00:00:00.000Z';

const sha = (seed: string): string => seed.repeat(64).slice(0, 64);

/** images 2件の最小宣言。over で bytes / sha を差し替えて「別内容」を作る */
function imagesDeclaration(over: Partial<{ a: number; b: number }> = {}): CollectedFiles {
  return {
    kind: 'images',
    items: [
      { bytes: over.a ?? 100, sha256: sha('a') },
      { bytes: over.b ?? 200, sha256: sha('b') }
    ]
  };
}

let platformId = 0;
let seq = 0;

async function createCollected(): Promise<number> {
  seq += 1;
  const externalId = `FS-${seq}`;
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

beforeEach(async () => {
  // collectedMetadata の cascade で collectedFileSet も消える
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  const platform = await db.platform.create({ data: { name: '束テスト' } });
  platformId = platform.id;
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('declareFileSet', () => {
  it('新規: pending・remaining は全件・ディレクトリができる', async () => {
    const collectedId = await createCollected();

    const result = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'created',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration()
    });

    expect(result.outcome).toBe('pending');
    if (result.outcome !== 'pending') throw new Error('unreachable');
    expect(result.remaining).toEqual([0, 1]);

    const row = await db.collectedFileSet.findUniqueOrThrow({ where: { id: result.setId } });
    expect(row.state).toBe('pending');
    expect(row.kind).toBe('images');
    expect(row.fileCount).toBe(2);
    expect(row.totalBytes).toBe(300n);
    expect(row.manifest).toBe(
      JSON.stringify([
        { bytes: 100, sha256: sha('a') },
        { bytes: 200, sha256: sha('b') }
      ])
    );
    expect(fs.existsSync(fileSetDir(dataDir, result.setId))).toBe(true);
  });

  it('同宣言で再投函: 同じ setId・途中まで置いたファイルは remaining から外れる', async () => {
    const collectedId = await createCollected();
    const first = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'created',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration()
    });
    if (first.outcome !== 'pending') throw new Error('unreachable');

    // 位置0だけ届いたことにする（拡張子は何でもよい）
    fs.writeFileSync(path.join(fileSetDir(dataDir, first.setId), '0001.png'), 'x');

    const second = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'updated',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration()
    });

    expect(second).toEqual({ outcome: 'pending', setId: first.setId, remaining: [1] });
    // 使い回しなので行も増えない
    expect(await db.collectedFileSet.count({ where: { collectedId } })).toBe(1);
  });

  it('別宣言: 旧 pending の行とディレクトリが消え新 setId になる', async () => {
    const collectedId = await createCollected();
    const first = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'created',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration()
    });
    if (first.outcome !== 'pending') throw new Error('unreachable');
    const oldDir = fileSetDir(dataDir, first.setId);
    expect(fs.existsSync(oldDir)).toBe(true);

    const second = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'updated',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration({ a: 999 })
    });

    expect(second.outcome).toBe('pending');
    if (second.outcome !== 'pending') throw new Error('unreachable');
    expect(second.setId).not.toBe(first.setId);
    expect(second.remaining).toEqual([0, 1]);

    expect(await db.collectedFileSet.findUnique({ where: { id: first.setId } })).toBeNull();
    expect(fs.existsSync(oldDir)).toBe(false);
    expect(fs.existsSync(fileSetDir(dataDir, second.setId))).toBe(true);
    // 入れ替えなので同時に存在する行は1つ
    expect(await db.collectedFileSet.count({ where: { collectedId } })).toBe(1);
  });

  describe('page（元のページ番号）', () => {
    /** 同じ画像 2 枚を、指定したページ番号で宣言する */
    function pagedDeclaration(pages: [number, number]): CollectedFiles {
      const base = imagesDeclaration();
      return { ...base, items: base.items.map((i, n) => ({ ...i, page: pages[n] })) };
    }

    it('page 付きの宣言は manifest に page を残す', async () => {
      const collectedId = await createCollected();
      const result = await declareFileSet(db, dataDir, {
        collectedId,
        outcome: 'created',
        collectedAt: COLLECTED_AT,
        files: pagedDeclaration([1, 3])
      });
      if (result.outcome !== 'pending') throw new Error('unreachable');

      const row = await db.collectedFileSet.findUniqueOrThrow({ where: { id: result.setId } });
      expect(row.manifest).toBe(
        JSON.stringify([
          { bytes: 100, sha256: sha('a'), page: 1 },
          { bytes: 200, sha256: sha('b'), page: 3 }
        ])
      );
    });

    it('同じ画像でもページ番号が違えば別の宣言（新しい束になる）', async () => {
      const collectedId = await createCollected();
      const first = await declareFileSet(db, dataDir, {
        collectedId,
        outcome: 'created',
        collectedAt: COLLECTED_AT,
        files: pagedDeclaration([1, 3])
      });
      if (first.outcome !== 'pending') throw new Error('unreachable');

      const second = await declareFileSet(db, dataDir, {
        collectedId,
        outcome: 'updated',
        collectedAt: COLLECTED_AT,
        files: pagedDeclaration([1, 5])
      });
      if (second.outcome !== 'pending') throw new Error('unreachable');
      expect(second.setId).not.toBe(first.setId);
    });

    it('同じページ番号での再投函は同じ束を使い回す', async () => {
      const collectedId = await createCollected();
      const first = await declareFileSet(db, dataDir, {
        collectedId,
        outcome: 'created',
        collectedAt: COLLECTED_AT,
        files: pagedDeclaration([1, 3])
      });
      if (first.outcome !== 'pending') throw new Error('unreachable');

      const second = await declareFileSet(db, dataDir, {
        collectedId,
        outcome: 'updated',
        collectedAt: COLLECTED_AT,
        files: pagedDeclaration([1, 3])
      });
      expect(second).toEqual({ outcome: 'pending', setId: first.setId, remaining: [0, 1] });
    });

    it('page の有無だけが違う宣言も別の宣言として扱う', async () => {
      const collectedId = await createCollected();
      const first = await declareFileSet(db, dataDir, {
        collectedId,
        outcome: 'created',
        collectedAt: COLLECTED_AT,
        files: imagesDeclaration()
      });
      if (first.outcome !== 'pending') throw new Error('unreachable');

      const second = await declareFileSet(db, dataDir, {
        collectedId,
        outcome: 'updated',
        collectedAt: COLLECTED_AT,
        files: pagedDeclaration([1, 2])
      });
      if (second.outcome !== 'pending') throw new Error('unreachable');
      expect(second.setId).not.toBe(first.setId);
    });
  });

  it('complete と同一: unchanged（残っていた pending は消える）', async () => {
    const collectedId = await createCollected();
    const declaration = imagesDeclaration();
    const manifest = JSON.stringify(
      declaration.items.map((i) => ({ bytes: i.bytes, sha256: i.sha256 }))
    );
    await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: declaration.kind,
        manifest,
        fileCount: declaration.items.length,
        totalBytes: 300n,
        collectedAt: new Date(COLLECTED_AT),
        completedAt: new Date(COLLECTED_AT)
      }
    });
    // 別内容の pending が並走している状態を作る
    const pending = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'pending',
        kind: 'images',
        manifest: JSON.stringify([{ bytes: 1, sha256: sha('z') }]),
        fileCount: 1,
        totalBytes: 1n,
        collectedAt: new Date(COLLECTED_AT)
      }
    });
    await fs.promises.mkdir(fileSetDir(dataDir, pending.id), { recursive: true });

    const result = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'updated',
      collectedAt: COLLECTED_AT,
      files: declaration
    });

    expect(result).toEqual({ outcome: 'unchanged' });
    expect(await db.collectedFileSet.findUnique({ where: { id: pending.id } })).toBeNull();
    expect(fs.existsSync(fileSetDir(dataDir, pending.id))).toBe(false);
    // complete 行は触れていない
    expect(await db.collectedFileSet.count({ where: { collectedId, state: 'complete' } })).toBe(1);
  });

  it('画像の束が完了した後に音声を宣言すると、画像の complete は残り、音声は pending になる', async () => {
    const collectedId = await createCollected();
    const images = imagesDeclaration();
    const complete = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'images',
        manifest: JSON.stringify(images.items.map((i) => ({ bytes: i.bytes, sha256: i.sha256 }))),
        fileCount: images.items.length,
        totalBytes: 300n,
        collectedAt: new Date(COLLECTED_AT),
        completedAt: new Date(COLLECTED_AT)
      }
    });

    const result = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'updated',
      collectedAt: COLLECTED_AT,
      files: { kind: 'audio', items: [{ bytes: 50, sha256: sha('c') }] }
    });

    expect(result.outcome).toBe('pending');
    expect(await db.collectedFileSet.findUnique({ where: { id: complete.id } })).not.toBeNull();
    const rows = await db.collectedFileSet.findMany({
      where: { collectedId },
      orderBy: { id: 'asc' }
    });
    expect(rows.map((r) => [r.kind, r.state])).toEqual([
      ['images', 'complete'],
      ['audio', 'pending']
    ]);
  });

  it('別の kind の pending は、新しい kind の宣言で捨てられない（同じ kind だけが入れ替わる）', async () => {
    const collectedId = await createCollected();
    const first = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'created',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration()
    });
    const second = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'updated',
      collectedAt: COLLECTED_AT,
      files: { kind: 'other', items: [{ bytes: 10, sha256: sha('d') }] }
    });
    expect(first.outcome).toBe('pending');
    expect(second.outcome).toBe('pending');
    expect(await db.collectedFileSet.count({ where: { collectedId, state: 'pending' } })).toBe(2);

    // 同じ kind（images）の別内容は images の pending だけを入れ替える
    await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'updated',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration({ a: 999 })
    });
    const rows = await db.collectedFileSet.findMany({ where: { collectedId, state: 'pending' } });
    expect(rows.map((r) => r.kind).sort()).toEqual(['images', 'other']);
    const firstId = (first as { setId: number }).setId;
    expect(await db.collectedFileSet.findUnique({ where: { id: firstId } })).toBeNull();
  });

  it('name が違うだけの宣言は同じ宣言として unchanged になる（name は manifest に入れない）', async () => {
    const collectedId = await createCollected();
    const declared = (name: string): CollectedFiles => ({
      kind: 'audio',
      items: [{ bytes: 100, sha256: sha('a'), name }]
    });
    await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'audio',
        manifest: JSON.stringify([{ bytes: 100, sha256: sha('a') }]),
        fileCount: 1,
        totalBytes: 100n,
        collectedAt: new Date(COLLECTED_AT),
        completedAt: new Date(COLLECTED_AT)
      }
    });

    const result = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'updated',
      collectedAt: COLLECTED_AT,
      files: declared('名前を直した後.wav')
    });

    expect(result).toEqual({ outcome: 'unchanged' });
  });

  it('name を付けた宣言の pending 束の manifest は bytes / sha256 だけを持つ', async () => {
    const collectedId = await createCollected();
    const result = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'created',
      collectedAt: COLLECTED_AT,
      files: { kind: 'other', items: [{ bytes: 100, sha256: sha('a'), name: '壁紙.zip' }] }
    });
    expect(result.outcome).toBe('pending');
    const row = await db.collectedFileSet.findFirstOrThrow({ where: { collectedId } });
    expect(JSON.parse(row.manifest)).toEqual([{ bytes: 100, sha256: sha('a') }]);
  });

  it('取り込み済み（importedAt あり）の complete と同一の宣言も unchanged（C7: finalize が取り込み済みにした行）', async () => {
    const collectedId = await createCollected();
    const declaration = imagesDeclaration();
    const manifest = JSON.stringify(
      declaration.items.map((i) => ({ bytes: i.bytes, sha256: i.sha256 }))
    );
    const imported = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: declaration.kind,
        manifest,
        fileCount: declaration.items.length,
        totalBytes: 300n,
        collectedAt: new Date(COLLECTED_AT),
        completedAt: new Date(COLLECTED_AT),
        importedAt: new Date(COLLECTED_AT),
        importedContentId: null
      }
    });

    const result = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'updated',
      collectedAt: COLLECTED_AT,
      files: declaration
    });

    expect(result).toEqual({ outcome: 'unchanged' });
    // 取り込み済みの行はそのまま（importedAt を消したり pending を作ったりしない）
    const row = await db.collectedFileSet.findUniqueOrThrow({ where: { id: imported.id } });
    expect(row.importedAt).not.toBeNull();
    expect(await db.collectedFileSet.count({ where: { collectedId } })).toBe(1);
  });

  it('kept: 何も作らない（束を一切読み書きしない）', async () => {
    const collectedId = await createCollected();

    const result = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'kept',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration()
    });

    expect(result).toEqual({ outcome: 'kept' });
    expect(await db.collectedFileSet.count({ where: { collectedId } })).toBe(0);
  });

  it('over-quota: 全束の合計を超えると行もディレクトリも作らない', async () => {
    const other = await createCollected();
    // 上限ギリギリまで埋める「他の採録」の完了済み束
    await db.collectedFileSet.create({
      data: {
        collectedId: other,
        state: 'complete',
        kind: 'images',
        manifest: '[]',
        fileCount: 1,
        totalBytes: BigInt(INBOX_TOTAL) - 50n,
        collectedAt: new Date(COLLECTED_AT),
        completedAt: new Date(COLLECTED_AT)
      }
    });

    const collectedId = await createCollected();
    const before = await db.collectedFileSet.count();

    const result = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'created',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration() // 合計300バイト。残り枠50バイトを超える
    });

    expect(result).toEqual({ outcome: 'over-quota' });
    expect(await db.collectedFileSet.count()).toBe(before);
    expect(await db.collectedFileSet.count({ where: { collectedId } })).toBe(0);
  });

  it('取り込み済みの行は上限の合計に含めない（C7: 実体を持たないので数えない）', async () => {
    const other = await createCollected();
    // over-quota のテストと同じ大きさだが、こちらは取り込み済み（importedAt あり）
    await db.collectedFileSet.create({
      data: {
        collectedId: other,
        state: 'complete',
        kind: 'images',
        manifest: '[]',
        fileCount: 1,
        totalBytes: BigInt(INBOX_TOTAL) - 50n,
        collectedAt: new Date(COLLECTED_AT),
        completedAt: new Date(COLLECTED_AT),
        importedAt: new Date(COLLECTED_AT),
        importedContentId: null
      }
    });

    const collectedId = await createCollected();

    const result = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'created',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration() // 合計300バイト。取り込み済み分を数えなければ上限内
    });

    expect(result.outcome).toBe('pending');
  });

  it('捨てる予定の pending 束は上限判定の合計に含めない', async () => {
    const collectedId = await createCollected();
    // 上限ギリギリの pending 束を作っておく（これは新宣言で捨てられる想定）
    const bigPending = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'pending',
        kind: 'images',
        manifest: JSON.stringify([{ bytes: 1, sha256: sha('z') }]),
        fileCount: 1,
        totalBytes: BigInt(INBOX_TOTAL) - 50n,
        collectedAt: new Date(COLLECTED_AT)
      }
    });
    await fs.promises.mkdir(fileSetDir(dataDir, bigPending.id), { recursive: true });

    // 別内容（300バイト）。bigPending を含めて数えると上限を超えるが、除けば超えない
    const result = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'updated',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration()
    });

    expect(result.outcome).toBe('pending');
    if (result.outcome !== 'pending') throw new Error('unreachable');
    expect(result.setId).not.toBe(bigPending.id);
    expect(await db.collectedFileSet.findUnique({ where: { id: bigPending.id } })).toBeNull();
  });

  it('使い回し（同宣言の再送）は上限判定をしない', async () => {
    const collectedId = await createCollected();
    const first = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'created',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration()
    });
    if (first.outcome !== 'pending') throw new Error('unreachable');

    // 他の採録の束で上限ギリギリまで埋める（初回作成時に既に計上済み、という体で後から積む）
    const other = await createCollected();
    await db.collectedFileSet.create({
      data: {
        collectedId: other,
        state: 'complete',
        kind: 'images',
        manifest: '[]',
        fileCount: 1,
        totalBytes: BigInt(INBOX_TOTAL),
        collectedAt: new Date(COLLECTED_AT),
        completedAt: new Date(COLLECTED_AT)
      }
    });

    const second = await declareFileSet(db, dataDir, {
      collectedId,
      outcome: 'updated',
      collectedAt: COLLECTED_AT,
      files: imagesDeclaration()
    });

    expect(second).toEqual({ outcome: 'pending', setId: first.setId, remaining: [0, 1] });
  });

  // ディスクの空き判定（getFreeBytes を注入し実 statfs を経由せず固定する）
  describe('disk-full: ディスクの空きが足りない', () => {
    it('空きが十分なら通常どおり pending になる', async () => {
      const collectedId = await createCollected();

      const result = await declareFileSet(
        db,
        dataDir,
        { collectedId, outcome: 'created', collectedAt: COLLECTED_AT, files: imagesDeclaration() },
        { getFreeBytes: async () => 1024 * 1024 * 1024 * 1024 } // 1 TiB
      );

      expect(result.outcome).toBe('pending');
    });

    it('空き − 予備 が宣言の合計に満たなければ disk-full で、行もディレクトリも作らない', async () => {
      const collectedId = await createCollected();
      // 既定の予備は 1 GiB。空き 1 GiB + 100 バイト（宣言の合計300バイトには満たない）
      const before = await db.collectedFileSet.count();

      const result = await declareFileSet(
        db,
        dataDir,
        { collectedId, outcome: 'created', collectedAt: COLLECTED_AT, files: imagesDeclaration() },
        { getFreeBytes: async () => 1024 * 1024 * 1024 + 100 }
      );

      expect(result).toEqual({ outcome: 'disk-full' });
      expect(await db.collectedFileSet.count()).toBe(before);
      expect(await db.collectedFileSet.count({ where: { collectedId } })).toBe(0);
    });

    it('settings.json の diskReserveBytes を反映する（admin が予備を上げれば早く disk-full になる）', async () => {
      const RESERVE = 1024 * 1024; // 許容される最小値（1 MiB）
      await writeAppSettings(dataDir, {
        ...defaultAppSettings,
        uploads: {
          ...defaultAppSettings.uploads,
          maxFileBytes: 1024 * 1024 * 1024 * 1024,
          diskReserveBytes: RESERVE
        }
      });
      const collectedId = await createCollected();

      // 予備ちょうどなら、空き = 予備 + 300（宣言の合計）で通るはず
      const ok = await declareFileSet(
        db,
        dataDir,
        { collectedId, outcome: 'created', collectedAt: COLLECTED_AT, files: imagesDeclaration() },
        { getFreeBytes: async () => RESERVE + 300 }
      );
      expect(ok.outcome).toBe('pending');

      const collectedId2 = await createCollected();
      const ng = await declareFileSet(
        db,
        dataDir,
        {
          collectedId: collectedId2,
          outcome: 'created',
          collectedAt: COLLECTED_AT,
          files: imagesDeclaration()
        },
        { getFreeBytes: async () => RESERVE + 299 }
      );
      expect(ng).toEqual({ outcome: 'disk-full' });

      // 以降のテストが既定値（50 GiB / 予備1GiB）を前提にできるよう settings.json を戻す
      await writeAppSettings(dataDir, defaultAppSettings);
    });

    it('全体の上限は settings.json の inboxFilesTotalBytes に従う（小さくすると over-quota になる）', async () => {
      const LIMIT = 1024 * 1024; // 許容される最小値（1 MiB）
      await writeAppSettings(dataDir, {
        ...defaultAppSettings,
        uploads: { ...defaultAppSettings.uploads, inboxFilesTotalBytes: LIMIT }
      });
      const collectedId = await createCollected();
      const declared = (bytes: number): CollectedFiles => ({
        kind: 'other',
        items: [{ bytes, sha256: sha('a') }]
      });
      try {
        const ok = await declareFileSet(
          db,
          dataDir,
          { collectedId, outcome: 'created', collectedAt: COLLECTED_AT, files: declared(LIMIT) },
          { getFreeBytes: async () => null }
        );
        expect(ok.outcome).toBe('pending');

        const collectedId2 = await createCollected();
        const ng = await declareFileSet(
          db,
          dataDir,
          {
            collectedId: collectedId2,
            outcome: 'created',
            collectedAt: COLLECTED_AT,
            files: declared(1)
          },
          { getFreeBytes: async () => null }
        );
        expect(ng).toEqual({ outcome: 'over-quota' });
      } finally {
        await writeAppSettings(dataDir, defaultAppSettings);
      }
    });

    it('空き容量が読めない（getFreeBytes が null）場合は判定を飛ばし通常どおり作る', async () => {
      const collectedId = await createCollected();

      const result = await declareFileSet(
        db,
        dataDir,
        { collectedId, outcome: 'created', collectedAt: COLLECTED_AT, files: imagesDeclaration() },
        { getFreeBytes: async () => null }
      );

      expect(result.outcome).toBe('pending');
    });

    it('使い回し（同宣言の再送）はディスク判定をしない（既に束がある）', async () => {
      const collectedId = await createCollected();
      const first = await declareFileSet(db, dataDir, {
        collectedId,
        outcome: 'created',
        collectedAt: COLLECTED_AT,
        files: imagesDeclaration()
      });
      if (first.outcome !== 'pending') throw new Error('unreachable');

      // 空き0（=常に disk-full になる状況）でも、同じ宣言の再送なら束を使い回すだけなので通る
      const second = await declareFileSet(
        db,
        dataDir,
        {
          collectedId,
          outcome: 'updated',
          collectedAt: COLLECTED_AT,
          files: imagesDeclaration()
        },
        { getFreeBytes: async () => 0 }
      );

      expect(second).toEqual({ outcome: 'pending', setId: first.setId, remaining: [0, 1] });
    });
  });
});
