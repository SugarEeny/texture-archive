import { describe, it, expect } from 'vitest';
import Uppy from '@uppy/core';
import {
  createJob,
  buildSlotsPayload,
  buildTusFiles,
  applyUppyProgress,
  markUploading,
  markFinalizing,
  markFailed,
  applyFinalizeProgress,
  attachFiles,
  retryFailed,
  pauseUploading,
  resumePaused,
  removeJob,
  dropDeletedContentJobs,
  isUploadStalled,
  hasActiveTransfer,
  STALL_THRESHOLD_MS,
  type UploadJob
} from './uploadQueueJobs';
import { createMockFileSlot } from '../test-utils/mockFileSlot';

function createTestJob(overrides: Partial<UploadJob> = {}): UploadJob {
  return {
    ...createJob({
      contentId: 1,
      contentTitle: 'テスト',
      fileSlots: [createMockFileSlot()],
      contentTypeId: 'manga'
    }),
    id: overrides.id ?? 'job-1',
    ...overrides
  };
}

describe('createJob', () => {
  it('デフォルトは mode=create / status=pending / progress=0 / error=null / slot0Keep=null', () => {
    const job = createJob({
      contentId: 5,
      contentTitle: 'タイトル',
      fileSlots: [],
      contentTypeId: 'cg'
    });
    expect(job.contentId).toBe(5);
    expect(job.mode).toBe('create');
    expect(job.status).toBe('pending');
    expect(job.progress).toBe(0);
    expect(job.error).toBeNull();
    expect(job.slot0Keep).toBeNull();
    expect(job.createdAt).toBeInstanceOf(Date);
    expect(job.id).toBeTruthy();
  });

  it('mode=edit / slot0Keep を指定できる', () => {
    const keep = [{ fileIndex: 0, entryName: 'p1.jpg' }];
    const job = createJob({
      contentId: 5,
      contentTitle: 't',
      fileSlots: [],
      contentTypeId: null,
      mode: 'edit',
      slot0Keep: keep
    });
    expect(job.mode).toBe('edit');
    expect(job.slot0Keep).toEqual(keep);
  });
});

describe('buildTusFiles', () => {
  function jobWith(contentId: number, files: File[][]): UploadJob {
    return createTestJob({
      contentId,
      fileSlots: files.map((f) => createMockFileSlot({ files: f }))
    });
  }

  it('スロットごとに作品 ID・スロット番号・ファイル名をメタに載せる', () => {
    const a = new File(['a'], 'a.cbz');
    const b = new File(['b'], 'b.mp4');
    const out = buildTusFiles(jobWith(3, [[a], [b]]));
    expect(out.map((f) => f.meta)).toEqual([
      { contentId: '3', slotIndex: '0', filename: 'a.cbz', relativePath: '3/0/a.cbz' },
      { contentId: '3', slotIndex: '1', filename: 'b.mp4', relativePath: '3/1/b.mp4' }
    ]);
    expect(out[0].data).toBe(a);
  });

  // Uppy は file.id を再開の指紋にし、id は名前・大きさ・更新日時（+ relativePath）から作る。
  // 作品が入らないと、失敗した前の作品宛てのアップロードを別の作品で再開して、ファイルが
  // 前の作品の .staging へ届いていた（TrueNAS で漫画が「表示できるページがありません」になった）
  it('同じファイルでも作品が違えば Uppy の id（再開の指紋）が別になる', () => {
    const file = new File(['same'], '灰色のメモ.cbz', { lastModified: 1 });
    const ids = [1, 3].map((contentId) => {
      const uppy = new Uppy();
      uppy.addFile(buildTusFiles(jobWith(contentId, [[file]]))[0]);
      const id = uppy.getFiles()[0].id;
      uppy.destroy();
      return id;
    });
    expect(ids[0]).not.toBe(ids[1]);
  });

  it('同じ作品なら id は変わらない（再読み込み後の再開は効く）', () => {
    const file = new File(['same'], 'a.cbz', { lastModified: 1 });
    const ids = [0, 1].map(() => {
      const uppy = new Uppy();
      uppy.addFile(buildTusFiles(jobWith(3, [[file]]))[0]);
      const id = uppy.getFiles()[0].id;
      uppy.destroy();
      return id;
    });
    expect(ids[0]).toBe(ids[1]);
  });
});

describe('buildSlotsPayload', () => {
  // 記事の本文の ta:pending/<slotKey>/… をサーバーが finalize 後に引く鍵
  it('各スロットの FileSlot.id を slotKey として送る（リトライ後も同じ）', () => {
    const job = createTestJob({
      status: 'failed',
      fileSlots: [
        createMockFileSlot({ id: 'main' }),
        createMockFileSlot({ id: 'variant_123', type: 'variant' })
      ]
    });
    const keysOf = (j: UploadJob) =>
      (buildSlotsPayload(j) as Array<Record<string, unknown>>).map((p) => p.slotKey);
    expect(keysOf(job)).toEqual(['main', 'variant_123']);
    const retried = retryFailed([job], job.id)[0];
    expect(keysOf(retried)).toEqual(['main', 'variant_123']);
  });

  // リテラルを送ると DB に保存され、表示側の自動採番（main / variantN。
  // docs/design_system.md §8.1）が効かなくなる
  it('label 未設定は null を送る（サーバが null で保存し表示は自動採番に任せる）', () => {
    const job = createTestJob({
      fileSlots: [
        createMockFileSlot({ type: 'main', label: '' }),
        createMockFileSlot({ id: 'slot-2', type: 'variant', label: '' })
      ]
    });
    const payload = buildSlotsPayload(job);
    expect(payload[0].label).toBeNull();
    expect(payload[1].label).toBeNull();
  });

  it('slot_0 のみ job.slot0Keep が keep として付与される', () => {
    const keep = [{ fileIndex: 0, entryName: 'p1.jpg' }];
    const job = createTestJob({
      slot0Keep: keep,
      fileSlots: [createMockFileSlot(), createMockFileSlot({ id: 'slot-2', type: 'variant' })]
    });
    const payload = buildSlotsPayload(job) as Array<Record<string, unknown>>;
    expect(payload[0].keep).toEqual(keep);
    expect('keep' in payload[1]).toBe(false);
  });

  it('slot0Keep が null なら slot_0 に keep キー自体が付かない', () => {
    const job = createTestJob({ slot0Keep: null });
    const payload = buildSlotsPayload(job) as Array<Record<string, unknown>>;
    expect('keep' in payload[0]).toBe(false);
  });

  it('バリアントスロットの existingContentId / keep（per-slot）が付与される', () => {
    const keep = [{ fileIndex: 1, entryName: null }];
    const job = createTestJob({
      fileSlots: [
        createMockFileSlot(),
        createMockFileSlot({ id: 'slot-2', type: 'variant', existingContentId: 42, keep })
      ]
    });
    const payload = buildSlotsPayload(job) as Array<Record<string, unknown>>;
    expect(payload[1].existingContentId).toBe(42);
    expect(payload[1].keep).toEqual(keep);
  });

  it('existingContentId 未設定ならキー自体が付かない（新規作成スロット）', () => {
    const job = createTestJob({
      fileSlots: [createMockFileSlot(), createMockFileSlot({ id: 'slot-2', type: 'variant' })]
    });
    const payload = buildSlotsPayload(job) as Array<Record<string, unknown>>;
    expect('existingContentId' in payload[1]).toBe(false);
  });

  it('contentTypeId / maturityRatingId / score / creators / tags を素通しする', () => {
    const creators = [{ id: 1, name: '作者', roleId: 'author' }];
    const tags = [{ id: null, name: 'タグ' }];
    const job = createTestJob({
      fileSlots: [
        createMockFileSlot({
          contentTypeId: 'cg',
          maturityRatingId: 'r18',
          score: 4,
          creators,
          tags
        })
      ]
    });
    const payload = buildSlotsPayload(job);
    expect(payload[0]).toMatchObject({
      contentTypeId: 'cg',
      maturityRatingId: 'r18',
      score: 4,
      creators,
      tags
    });
  });
});

describe('状態遷移', () => {
  it('applyUppyProgress: uploading のジョブのみ progress 更新', () => {
    const jobs = [
      createTestJob({ id: 'a', status: 'uploading', progress: 10 }),
      createTestJob({ id: 'b', status: 'pending', progress: 0 })
    ];
    const next = applyUppyProgress(jobs, 55);
    expect(next[0].progress).toBe(55);
    expect(next[1].progress).toBe(0);
  });

  it('markUploading: 対象ジョブを uploading / progress=0 にする', () => {
    const jobs = [createTestJob({ id: 'a', status: 'pending', progress: 30 })];
    const next = markUploading(jobs, 'a');
    expect(next[0]).toMatchObject({ status: 'uploading', progress: 0 });
  });

  it('markFinalizing: 対象ジョブを finalizing / progress=100 にする', () => {
    const jobs = [createTestJob({ id: 'a', status: 'uploading', progress: 80 })];
    const next = markFinalizing(jobs, 'a');
    expect(next[0]).toMatchObject({ status: 'finalizing', progress: 100 });
  });

  it('markFailed: Error は message、非 Error は String() でエラー文字列化', () => {
    const jobs = [createTestJob({ id: 'a', status: 'finalizing' })];
    expect(markFailed(jobs, 'a', new Error('boom'))[0]).toMatchObject({
      status: 'failed',
      error: 'boom'
    });
    expect(markFailed(jobs, 'a', 'raw')[0]).toMatchObject({ status: 'failed', error: 'raw' });
  });

  it('applyFinalizeProgress: hashing + done/total ありは progress を割合更新', () => {
    const jobs = [createTestJob({ id: 'a', status: 'finalizing', progress: 100 })];
    const fp = { step: 'hashing' as const, done: 3, total: 4, slotOrdinal: 1, slotCount: 1 };
    const next = applyFinalizeProgress(jobs, 'a', fp);
    expect(next[0].progress).toBe(75);
    expect(next[0].finalizeProgress).toEqual(fp);
  });

  it('applyFinalizeProgress: hashing 以外は progress を維持する', () => {
    const jobs = [createTestJob({ id: 'a', status: 'finalizing', progress: 100 })];
    const fp = { step: 'archiving' as const, slotOrdinal: 1, slotCount: 1 };
    const next = applyFinalizeProgress(jobs, 'a', fp);
    expect(next[0].progress).toBe(100);
    expect(next[0].finalizeProgress).toEqual(fp);
  });

  it('attachFiles: fileSlots 差し替え + pending / error=null / progress=0', () => {
    const jobs = [createTestJob({ id: 'a', status: 'awaiting_resume', error: 'x', progress: 50 })];
    const slots = [createMockFileSlot({ id: 'new-slot' })];
    const next = attachFiles(jobs, 'a', slots);
    expect(next[0]).toMatchObject({ status: 'pending', error: null, progress: 0 });
    expect(next[0].fileSlots).toBe(slots);
  });

  it('retryFailed: failed のみ pending に戻す（他ステータスは不変）', () => {
    const jobs = [
      createTestJob({ id: 'a', status: 'failed', error: 'x', progress: 50 }),
      createTestJob({ id: 'b', status: 'uploading' })
    ];
    const next = retryFailed(jobs, 'a');
    expect(next[0]).toMatchObject({ status: 'pending', error: null, progress: 0 });
    expect(retryFailed(jobs, 'b')[1].status).toBe('uploading');
  });

  it('pauseUploading / resumePaused: ステータスガード付き遷移', () => {
    const uploading = [createTestJob({ id: 'a', status: 'uploading' })];
    expect(pauseUploading(uploading, 'a')[0].status).toBe('paused');
    expect(pauseUploading([createTestJob({ id: 'a', status: 'pending' })], 'a')[0].status).toBe(
      'pending'
    );
    const paused = [createTestJob({ id: 'a', status: 'paused' })];
    expect(resumePaused(paused, 'a')[0].status).toBe('uploading');
    expect(resumePaused([createTestJob({ id: 'a', status: 'failed' })], 'a')[0].status).toBe(
      'failed'
    );
  });

  it('removeJob: 対象ジョブを取り除く', () => {
    const jobs = [createTestJob({ id: 'a' }), createTestJob({ id: 'b' })];
    const next = removeJob(jobs, 'a');
    expect(next.map((j) => j.id)).toEqual(['b']);
  });
});

describe('isUploadStalled', () => {
  it('経過時間が閾値未満なら false', () => {
    expect(isUploadStalled(1000, 1000 + STALL_THRESHOLD_MS - 1)).toBe(false);
  });

  it('経過時間が閾値以上なら true', () => {
    expect(isUploadStalled(1000, 1000 + STALL_THRESHOLD_MS)).toBe(true);
  });

  it('カスタム閾値を指定できる', () => {
    expect(isUploadStalled(1000, 1500, 1000)).toBe(false);
    expect(isUploadStalled(1000, 2000, 1000)).toBe(true);
  });
});

// 離脱の確認（beforeunload）と引っ張って更新の停止が同じ条件で判定するための関数
describe('hasActiveTransfer', () => {
  it('送信中または取り込み処理中のジョブがあれば true', () => {
    expect(hasActiveTransfer([createTestJob({ status: 'uploading' })])).toBe(true);
    expect(hasActiveTransfer([createTestJob({ status: 'finalizing' })])).toBe(true);
  });

  it('待機・一時停止・失敗だけなら false', () => {
    expect(hasActiveTransfer([])).toBe(false);
    expect(
      hasActiveTransfer([
        createTestJob({ status: 'pending' }),
        createTestJob({ status: 'paused' }),
        createTestJob({ status: 'failed' })
      ])
    ).toBe(false);
  });
});

describe('dropDeletedContentJobs', () => {
  it('完全削除した作品の失敗・再選択待ちのジョブを外し、片付ける作品 id を返す', () => {
    const jobs = [
      createTestJob({ id: 'a', contentId: 1, status: 'failed' }),
      createTestJob({ id: 'b', contentId: 2, status: 'awaiting_resume' }),
      createTestJob({ id: 'c', contentId: 3, status: 'failed' })
    ];
    const result = dropDeletedContentJobs(jobs, [1, 2]);
    expect(result.jobs.map((j) => j.id)).toEqual(['c']);
    expect(result.abortContentIds).toEqual([1, 2]);
  });

  // 動いているジョブを外すには転送を止める処理が要る。それは取り消しの役目なので触らない
  it('待機中・転送中・一時停止中・仕上げ中のジョブは残す', () => {
    const jobs = (['pending', 'uploading', 'paused', 'finalizing'] as const).map((status) =>
      createTestJob({ id: status, contentId: 1, status })
    );
    const result = dropDeletedContentJobs(jobs, [1]);
    expect(result.jobs).toEqual(jobs);
    expect(result.abortContentIds).toEqual([]);
  });

  it('同じ作品のジョブが複数あっても片付けは 1 回', () => {
    const jobs = [
      createTestJob({ id: 'a', contentId: 1, status: 'failed' }),
      createTestJob({ id: 'b', contentId: 1, status: 'awaiting_resume' })
    ];
    expect(dropDeletedContentJobs(jobs, [1]).abortContentIds).toEqual([1]);
  });

  // 外すものが無いのに新しい配列を返すと、無関係な削除のたびにキューが再描画・保存される
  it('外すものが無ければ同じ配列を返す', () => {
    const jobs = [createTestJob({ id: 'a', contentId: 1, status: 'failed' })];
    expect(dropDeletedContentJobs(jobs, [9]).jobs).toBe(jobs);
  });
});
