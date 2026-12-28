// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import {
  BULK_WRITE_STEP_ORDER,
  countBulkWriteTargets,
  loadBulkWriteCandidates,
  selectBulkWriteTargets,
  type BulkWriteCandidate
} from './bulkWriteTargets';

/**
 * 既定で「対象になる」候補。各テストで壊す項目だけ上書きする。
 * path/fileName は id ごとに変える（固定にすると重複排除で意図せず畳まれるため）。
 */
function candidate(overrides: Partial<BulkWriteCandidate> = {}): BulkWriteCandidate {
  const id = overrides.id ?? 1;
  return {
    id,
    title: `作品${id}`,
    contentTypeId: 'manga',
    path: `/data/contents/${id}`,
    comicInfoWrittenHash: null,
    fileSourceContentId: null,
    files: [{ fileIndex: 0, fileName: 'book.cbz', length: 20 }],
    ...overrides
  };
}

describe('selectBulkWriteTargets', () => {
  it('manga / cg 以外の種別を除外する', () => {
    const got = selectBulkWriteTargets([candidate({ contentTypeId: 'video' })], { mode: 'all' });
    expect(got).toEqual([]);
  });

  it('cg は対象になる', () => {
    const got = selectBulkWriteTargets([candidate({ contentTypeId: 'cg' })], { mode: 'all' });
    expect(got.map((t) => t.id)).toEqual([1]);
  });

  it('path が無い（未 finalize）候補を除外する', () => {
    const got = selectBulkWriteTargets([candidate({ path: null })], { mode: 'all' });
    expect(got).toEqual([]);
  });

  it('実体の借り手（fileSourceContentId あり）を除外する', () => {
    const got = selectBulkWriteTargets([candidate({ fileSourceContentId: 99 })], { mode: 'all' });
    expect(got).toEqual([]);
  });

  it('複数ファイルの候補を除外する', () => {
    const got = selectBulkWriteTargets(
      [
        candidate({
          files: [
            { fileIndex: 0, fileName: 'a.cbz', length: 10 },
            { fileIndex: 1, fileName: 'b.cbz', length: 10 }
          ]
        })
      ],
      { mode: 'all' }
    );
    expect(got).toEqual([]);
  });

  it('PDF（大文字小文字を無視）の候補を除外する', () => {
    const got = selectBulkWriteTargets(
      [
        candidate({ id: 1, files: [{ fileIndex: 0, fileName: 'book.pdf', length: 10 }] }),
        candidate({ id: 2, files: [{ fileIndex: 0, fileName: 'book.PDF', length: 10 }] })
      ],
      { mode: 'all' }
    );
    expect(got).toEqual([]);
  });

  it('0 ページの候補を除外する', () => {
    const got = selectBulkWriteTargets(
      [candidate({ files: [{ fileIndex: 0, fileName: 'book.cbz', length: 0 }] })],
      { mode: 'all' }
    );
    expect(got).toEqual([]);
  });

  // 重複したまま両方書くと後勝ちで実体が更新され、前者の記録が嘘になる
  it('同じ cbz を指す候補は id の小さい方だけ残す', () => {
    const got = selectBulkWriteTargets(
      [
        candidate({
          id: 5,
          path: '/data/contents/x',
          files: [{ fileIndex: 0, fileName: 's.cbz', length: 1 }]
        }),
        candidate({
          id: 2,
          path: '/data/contents/x',
          files: [{ fileIndex: 0, fileName: 's.cbz', length: 1 }]
        })
      ],
      { mode: 'all' }
    );
    expect(got.map((t) => t.id)).toEqual([2]);
  });

  it('mode: pending は書き込み済み（hash あり）を除外する', () => {
    const got = selectBulkWriteTargets(
      [
        candidate({ id: 1, comicInfoWrittenHash: null }),
        candidate({ id: 2, comicInfoWrittenHash: 'abc' })
      ],
      { mode: 'pending' }
    );
    expect(got.map((t) => t.id)).toEqual([1]);
  });

  it('mode: all は書き込み済みも含める', () => {
    const got = selectBulkWriteTargets(
      [
        candidate({ id: 1, comicInfoWrittenHash: null }),
        candidate({ id: 2, comicInfoWrittenHash: 'abc' })
      ],
      { mode: 'all' }
    );
    expect(got.map((t) => t.id).sort()).toEqual([1, 2]);
  });

  it('hash の有無で step を振り分ける', () => {
    const got = selectBulkWriteTargets(
      [
        candidate({ id: 1, comicInfoWrittenHash: null }),
        candidate({ id: 2, comicInfoWrittenHash: 'abc' })
      ],
      { mode: 'all' }
    );
    expect(got.map((t) => [t.id, t.step])).toEqual([
      [1, 'new'],
      [2, 'recheck']
    ]);
  });

  it('step 順（new → recheck）、同じ step の中は id 降順で並ぶ', () => {
    const got = selectBulkWriteTargets(
      [
        candidate({ id: 1, comicInfoWrittenHash: 'x' }),
        candidate({ id: 5, comicInfoWrittenHash: null }),
        candidate({ id: 3, comicInfoWrittenHash: null }),
        candidate({ id: 9, comicInfoWrittenHash: 'x' })
      ],
      { mode: 'all' }
    );
    expect(got.map((t) => t.id)).toEqual([5, 3, 9, 1]);
  });

  it('limit は並べ替え後の先頭 N 件', () => {
    const got = selectBulkWriteTargets(
      [candidate({ id: 1 }), candidate({ id: 5 }), candidate({ id: 3 })],
      { mode: 'all', limit: 2 }
    );
    expect(got.map((t) => t.id)).toEqual([5, 3]);
  });

  it('limit 0 以下は 0 件（全件扱いにしない）', () => {
    const got = selectBulkWriteTargets([candidate({ id: 1 }), candidate({ id: 2 })], {
      mode: 'all',
      limit: 0
    });
    expect(got).toEqual([]);
  });

  it('候補が空なら空', () => {
    expect(selectBulkWriteTargets([], { mode: 'all' })).toEqual([]);
  });
});

describe('countBulkWriteTargets', () => {
  it('総数・未書き込み・書き込み済みを数える', () => {
    const got = countBulkWriteTargets([
      candidate({ id: 1, comicInfoWrittenHash: null }),
      candidate({ id: 2, comicInfoWrittenHash: 'abc' }),
      candidate({ id: 3, comicInfoWrittenHash: null }),
      candidate({ id: 4, contentTypeId: 'video' }) // 対象外は数に入れない
    ]);
    expect(got).toEqual({ total: 3, pendingTotal: 2, alreadyWrittenTotal: 1 });
  });

  it('重複排除後の数を返す', () => {
    const got = countBulkWriteTargets([
      candidate({
        id: 5,
        path: '/data/contents/x',
        files: [{ fileIndex: 0, fileName: 's.cbz', length: 1 }]
      }),
      candidate({
        id: 2,
        path: '/data/contents/x',
        files: [{ fileIndex: 0, fileName: 's.cbz', length: 1 }]
      })
    ]);
    expect(got).toEqual({ total: 1, pendingTotal: 1, alreadyWrittenTotal: 0 });
  });

  it('空なら全て 0', () => {
    expect(countBulkWriteTargets([])).toEqual({
      total: 0,
      pendingTotal: 0,
      alreadyWrittenTotal: 0
    });
  });
});

describe('BULK_WRITE_STEP_ORDER', () => {
  it('new → recheck の順で 1 度ずつ含む', () => {
    expect(BULK_WRITE_STEP_ORDER).toEqual(['new', 'recheck']);
  });
});

describe('loadBulkWriteCandidates', () => {
  const db = createTestDb('test156.db');

  async function ensureMasters(): Promise<void> {
    for (const [id, name] of [
      ['manga', '漫画'],
      ['video', '動画']
    ] as const) {
      await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
    }
  }

  beforeEach(async () => {
    await db.contentFile.deleteMany();
    await db.content.deleteMany();
    await ensureMasters();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it('ゴミ箱と対象外の種別を除き、列を正しく写す', async () => {
    const pendingA = await db.content.create({
      data: {
        title: '未書き込みA',
        contentTypeId: 'manga',
        path: 'contents/pending-a',
        contentFiles: { create: [{ fileIndex: 0, fileName: 'a.cbz', length: 10 }] }
      }
    });
    const pendingB = await db.content.create({
      data: {
        title: '未書き込みB',
        contentTypeId: 'manga',
        path: 'contents/pending-b',
        contentFiles: { create: [{ fileIndex: 0, fileName: 'b.cbz', length: 20 }] }
      }
    });
    const written = await db.content.create({
      data: {
        title: '書き込み済み',
        contentTypeId: 'manga',
        path: 'contents/written',
        comicInfoWrittenHash: 'abc',
        contentFiles: { create: [{ fileIndex: 0, fileName: 'c.cbz', length: 5 }] }
      }
    });
    await db.content.create({
      data: {
        title: '動画',
        contentTypeId: 'video',
        path: 'contents/video',
        contentFiles: { create: [{ fileIndex: 0, fileName: 'v.mp4', length: 60000 }] }
      }
    });
    await db.content.create({
      data: {
        title: 'ゴミ箱の cbz',
        contentTypeId: 'manga',
        path: 'contents/trashed',
        deletedAt: new Date(),
        contentFiles: { create: [{ fileIndex: 0, fileName: 'd.cbz', length: 5 }] }
      }
    });

    const candidates = await loadBulkWriteCandidates(db);

    // video とゴミ箱は含まれない
    expect(candidates.map((c) => c.title).sort()).toEqual(
      ['未書き込みA', '未書き込みB', '書き込み済み'].sort()
    );

    const got = candidates.find((c) => c.id === pendingA.id);
    expect(got).toEqual({
      id: pendingA.id,
      title: '未書き込みA',
      contentTypeId: 'manga',
      path: 'contents/pending-a',
      comicInfoWrittenHash: null,
      fileSourceContentId: null,
      files: [{ fileIndex: 0, fileName: 'a.cbz', length: 10 }]
    });

    const gotWritten = candidates.find((c) => c.id === written.id);
    expect(gotWritten?.comicInfoWrittenHash).toBe('abc');

    // selectBulkWriteTargets と組み合わせると pending 2 件が id 降順（新しい順）で出る。
    // pendingB は pendingA の後に作成したため id が大きく、先に出る
    const targets = selectBulkWriteTargets(candidates, { mode: 'pending' });
    expect(targets.map((t) => t.id)).toEqual([pendingB.id, pendingA.id]);
  });
});
