import { describe, expect, it } from 'vitest';
import type {
  CollectedCompleteFileSet,
  CollectedFileSetGroup,
  CollectedFileSetGroupDetail,
  CollectedPendingFileSet
} from '../../../server/helpers/inbox/collectedDtoTypes';
import {
  buildFileSetPanelView,
  collectedFileSetElapsedLabel,
  collectedFileSetSummaryLabel,
  collectedRowFileBadge,
  COLLECTED_FILE_SET_WORDING
} from './collectedFileSetView';

const NOW = new Date('2026-09-24T13:45:00.000Z');

// ローカル 2026-09-24 10:45（表示ラベルの検算がタイムゾーンに左右されないよう local Date から作る）
const COMPLETED_AT = new Date(2026, 8, 24, 10, 45).toISOString();

function completeSetOf(
  overrides: Partial<CollectedCompleteFileSet> = {}
): CollectedCompleteFileSet {
  return {
    setId: 1,
    kind: 'images',
    fileCount: 40,
    totalBytes: 10 * 1024 * 1024,
    completedAt: COMPLETED_AT,
    imported: null,
    ...overrides
  };
}

function pendingSetOf(overrides: Partial<CollectedPendingFileSet> = {}): CollectedPendingFileSet {
  return {
    setId: 2,
    kind: 'images',
    fileCount: 40,
    totalBytes: 5 * 1024 * 1024,
    createdAt: '2026-09-24T10:45:00.000Z',
    active: false,
    stale: false,
    ...overrides
  };
}

function fileSetsOf(
  overrides: Partial<Pick<CollectedFileSetGroup, 'complete' | 'pending'>> = {}
): Pick<CollectedFileSetGroup, 'complete' | 'pending'> {
  return { complete: null, pending: null, ...overrides };
}

/** 同じ kind の群の詳細（`GET .../files` の groups の 1 要素から kind を除いたもの） */
function detailOf(
  overrides: Partial<Pick<CollectedFileSetGroupDetail, 'complete' | 'pending'>> = {}
): Pick<CollectedFileSetGroupDetail, 'complete' | 'pending'> {
  return { complete: null, pending: null, ...overrides };
}

describe('collectedFileSetSummaryLabel', () => {
  it('音声は「本」で数える（動画も本・画像は枚・その他は件）', () => {
    const label = (kind: 'audio' | 'video' | 'images' | 'other') =>
      collectedFileSetSummaryLabel({ kind, fileCount: 2, totalBytes: 1024 });
    expect(label('audio')).toBe('音声 2 本・1.0 KB');
    expect(label('video')).toBe('動画 2 本・1.0 KB');
    expect(label('images')).toBe('画像 2 枚・1.0 KB');
    expect(label('other')).toBe('その他 2 件・1.0 KB');
  });

  it('images は「画像 N 枚・サイズ」', () => {
    expect(
      collectedFileSetSummaryLabel({ kind: 'images', fileCount: 40, totalBytes: 10 * 1024 * 1024 })
    ).toBe('画像 40 枚・10.0 MB');
  });

  it('text は「本文 N 件・サイズ」', () => {
    expect(collectedFileSetSummaryLabel({ kind: 'text', fileCount: 1, totalBytes: 2048 })).toBe(
      '本文 1 件・2.0 KB'
    );
  });
});

describe('collectedFileSetElapsedLabel', () => {
  it('60分未満は「N分前から」', () => {
    const from = new Date(NOW.getTime() - 12 * 60000).toISOString();
    expect(collectedFileSetElapsedLabel(from, NOW)).toBe('12分前から');
  });

  it('24時間未満は「N時間前から」', () => {
    const from = new Date(NOW.getTime() - 3 * 3600000).toISOString();
    expect(collectedFileSetElapsedLabel(from, NOW)).toBe('3時間前から');
  });

  it('24時間以上は「N日前から」', () => {
    const from = new Date(NOW.getTime() - 26 * 3600000).toISOString();
    expect(collectedFileSetElapsedLabel(from, NOW)).toBe('1日前から');
  });

  it('未来の日時（時計のずれ）は0分前からにする', () => {
    const from = new Date(NOW.getTime() + 5 * 60000).toISOString();
    expect(collectedFileSetElapsedLabel(from, NOW)).toBe('0分前から');
  });
});

describe('collectedRowFileBadge', () => {
  it('完了・未取り込みは ready（画像は件数入りの text + fileKind）', () => {
    expect(collectedRowFileBadge(fileSetsOf({ complete: completeSetOf() }))).toEqual({
      kind: 'ready',
      text: '画像40',
      fileKind: 'images'
    });
  });

  it('text の完了は「本文N」・fileKind=text', () => {
    expect(
      collectedRowFileBadge(fileSetsOf({ complete: completeSetOf({ kind: 'text', fileCount: 1 }) }))
    ).toEqual({ kind: 'ready', text: '本文1', fileKind: 'text' });
  });

  it('受信途中・通信中（active）は receiving', () => {
    expect(
      collectedRowFileBadge(fileSetsOf({ pending: pendingSetOf({ active: true, stale: false }) }))
    ).toEqual({ kind: 'receiving' });
  });

  it('受信途中・通信なしは waiting（スピナー無し）', () => {
    expect(
      collectedRowFileBadge(fileSetsOf({ pending: pendingSetOf({ active: false, stale: false }) }))
    ).toEqual({ kind: 'waiting' });
  });

  it('放置（stale）は stale', () => {
    expect(
      collectedRowFileBadge(fileSetsOf({ pending: pendingSetOf({ active: false, stale: true }) }))
    ).toEqual({ kind: 'stale' });
  });

  it('完了(未取り込み)と受信途中が並走していれば完了の方を出す', () => {
    expect(
      collectedRowFileBadge(
        fileSetsOf({ complete: completeSetOf(), pending: pendingSetOf({ active: true }) })
      )
    ).toEqual({ kind: 'ready', text: '画像40', fileKind: 'images' });
  });

  // 取り込み済みだけなら何も出さない。そこへ新しい作品ファイルが届き始めたら、受信の状態は
  // 隠さない（ユーザー承認済み。取り込み済みの印より「今届いている」ことの方が要る）
  it('取り込み済みだけなら null、新しい作品ファイルを受信中なら受信の状態を出す', () => {
    const imported = completeSetOf({ imported: { contentId: 5, at: '2026-09-24T12:00:00.000Z' } });
    expect(collectedRowFileBadge(fileSetsOf({ complete: imported }))).toBeNull();
    expect(
      collectedRowFileBadge(
        fileSetsOf({ complete: imported, pending: pendingSetOf({ active: true }) })
      )
    ).toEqual({ kind: 'receiving' });
  });

  it('両方無ければ null', () => {
    expect(collectedRowFileBadge(fileSetsOf())).toBeNull();
  });
});

describe('buildFileSetPanelView', () => {
  it('complete も pending も無ければ none（節ごと出さない）', () => {
    expect(buildFileSetPanelView(detailOf(), fileSetsOf(), NOW)).toEqual({ kind: 'none' });
  });

  describe('receiving', () => {
    it('detail 未取得の間は received / receivedBytes が null（件数・バイトとも不明）', () => {
      const view = buildFileSetPanelView(null, fileSetsOf({ pending: pendingSetOf() }), NOW);
      expect(view).toEqual({
        kind: 'receiving',
        received: null,
        total: 40,
        receivedBytes: null,
        totalBytes: 5 * 1024 * 1024,
        elapsedLabel: '3時間前から',
        stale: false,
        active: false
      });
    });

    // 通信中かどうかは一覧の要約（summary）でも分かる。詳細が届けば詳細の値で差し替える
    it('通信中かどうか（active）は summary から取り、detail が届けば detail の値にする', () => {
      const fromSummary = buildFileSetPanelView(
        null,
        fileSetsOf({ pending: pendingSetOf({ active: true }) }),
        NOW
      );
      expect(fromSummary).toMatchObject({ kind: 'receiving', active: true });

      const detail = detailOf({
        pending: { ...pendingSetOf({ active: false }), received: 1, receivedBytes: 1, stale: false }
      });
      const fromDetail = buildFileSetPanelView(
        detail,
        fileSetsOf({ pending: pendingSetOf({ active: true }) }),
        NOW
      );
      expect(fromDetail).toMatchObject({ kind: 'receiving', active: false });
    });

    it('totalBytes は detail 未取得でも summary（pending.totalBytes）から分かる', () => {
      const view = buildFileSetPanelView(
        null,
        fileSetsOf({ pending: pendingSetOf({ totalBytes: 999 }) }),
        NOW
      );
      expect(view).toMatchObject({ kind: 'receiving', totalBytes: 999 });
    });

    it('detail が届けば received / receivedBytes / stale を差し替える', () => {
      const detail = detailOf({
        pending: { ...pendingSetOf(), received: 12, receivedBytes: 1024, stale: false }
      });
      const view = buildFileSetPanelView(detail, fileSetsOf({ pending: pendingSetOf() }), NOW);
      expect(view).toMatchObject({
        kind: 'receiving',
        received: 12,
        receivedBytes: 1024,
        stale: false
      });
    });

    it('stale なら放置扱い', () => {
      const detail = detailOf({
        pending: { ...pendingSetOf(), received: 3, receivedBytes: 512, stale: true }
      });
      const view = buildFileSetPanelView(detail, fileSetsOf({ pending: pendingSetOf() }), NOW);
      expect(view).toMatchObject({ kind: 'receiving', stale: true });
    });
  });

  describe('ready', () => {
    it('完了・未取り込みは ready（detail 未取得の間は hasPreview=false）', () => {
      const view = buildFileSetPanelView(null, fileSetsOf({ complete: completeSetOf() }), NOW);
      expect(view).toEqual({
        kind: 'ready',
        summaryLabel: '画像 40 枚・10.0 MB',
        completedAtLabel: '2026/09/24 10:45 に完了',
        hasPreview: false,
        concurrentReceiving: false,
        concurrentActive: false,
        names: []
      });
    });

    it('detail.complete.files があれば hasPreview=true', () => {
      const detail = detailOf({
        complete: {
          ...completeSetOf(),
          files: [{ index: 0, name: '001.jpg', bytes: 100 }],
          missing: []
        }
      });
      const view = buildFileSetPanelView(detail, fileSetsOf({ complete: completeSetOf() }), NOW);
      expect(view).toMatchObject({ kind: 'ready', hasPreview: true });
    });

    it('images の束: 出せる画像の先頭の位置、psd / clip だけなら null と形式ラベル', () => {
      const withFiles = (names: string[]) =>
        buildFileSetPanelView(
          detailOf({
            complete: {
              ...completeSetOf(),
              files: names.map((name, index) => ({ index, name, bytes: 1 })),
              missing: []
            }
          }),
          fileSetsOf({ complete: completeSetOf() }),
          NOW
        );
      expect(withFiles(['0001.psd', '0002.png'])).toMatchObject({
        previewIndex: 1,
        formatLabel: null
      });
      expect(withFiles(['0001.clip', '0002.psd'])).toMatchObject({
        previewIndex: null,
        formatLabel: 'CLIP'
      });
    });

    it('pending も同時にあれば concurrentReceiving=true', () => {
      const view = buildFileSetPanelView(
        null,
        fileSetsOf({ complete: completeSetOf(), pending: pendingSetOf() }),
        NOW
      );
      expect(view).toMatchObject({
        kind: 'ready',
        concurrentReceiving: true,
        concurrentActive: false
      });
    });

    it('並走する pending が通信中なら concurrentActive=true', () => {
      const view = buildFileSetPanelView(
        null,
        fileSetsOf({ complete: completeSetOf(), pending: pendingSetOf({ active: true }) }),
        NOW
      );
      expect(view).toMatchObject({ kind: 'ready', concurrentActive: true });
    });
  });

  it('detail.complete.missing があれば missing（欠け。削除だけ可能）', () => {
    const detail = detailOf({
      complete: { ...completeSetOf(), files: [], missing: [3, 7] }
    });
    const view = buildFileSetPanelView(detail, fileSetsOf({ complete: completeSetOf() }), NOW);
    expect(view).toEqual({
      kind: 'missing',
      summaryLabel: '画像 40 枚・10.0 MB',
      missingCount: 2
    });
  });

  describe('imported', () => {
    const importedAt = new Date(2026, 8, 24, 21, 0).toISOString(); // ローカル 2026-09-24 21:00

    it('取り込み済みで作品が残っていれば contentDeleted=false', () => {
      const imported = completeSetOf({ imported: { contentId: 5, at: importedAt } });
      const view = buildFileSetPanelView(detailOf(), fileSetsOf({ complete: imported }), NOW);
      expect(view).toEqual({
        kind: 'imported',
        contentId: 5,
        atLabel: '2026/09/24 21:00',
        contentDeleted: false
      });
    });

    it('取り込み先の contentId が null なら contentDeleted=true（「作品は削除済み」）', () => {
      const imported = completeSetOf({ imported: { contentId: null, at: importedAt } });
      const view = buildFileSetPanelView(detailOf(), fileSetsOf({ complete: imported }), NOW);
      expect(view).toMatchObject({ kind: 'imported', contentId: null, contentDeleted: true });
    });
  });
});

describe('COLLECTED_FILE_SET_WORDING.deleteConfirm', () => {
  it('採録は残ることと、採録し直すと再送されることの両方に触れる', () => {
    const body = COLLECTED_FILE_SET_WORDING.deleteConfirm.body.join('');
    expect(body).toContain('採録そのものは残ります');
    expect(body).toContain('採録し直すと作品ファイルは再送されます');
  });
});
