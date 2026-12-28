import { describe, expect, it } from 'vitest';
import type {
  CollectedCompleteFileSet,
  CollectedFileSetGroup,
  CollectedFileSetGroupDetail,
  CollectedFilesDetail,
  CollectedPendingFileSet
} from '../../../server/helpers/inbox/collectedDtoTypes';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import {
  buildFileSetGroupViews,
  collectedFileSetFetchKey,
  collectedCreateBlock,
  collectedRowFileBadges,
  isStillReceivingByKind
} from './collectedFileSetGroupView';

const NOW = new Date('2026-09-24T13:45:00.000Z');
const COMPLETED_AT = new Date(2026, 8, 24, 10, 45).toISOString();

function completeOf(
  kind: CollectedFileKind,
  setId: number,
  overrides: Partial<CollectedCompleteFileSet> = {}
): CollectedCompleteFileSet {
  return {
    setId,
    kind,
    fileCount: 2,
    totalBytes: 1024,
    completedAt: COMPLETED_AT,
    imported: null,
    ...overrides
  };
}

function pendingOf(
  kind: CollectedFileKind,
  setId: number,
  overrides: Partial<CollectedPendingFileSet> = {}
): CollectedPendingFileSet {
  return {
    setId,
    kind,
    fileCount: 3,
    totalBytes: 3000,
    createdAt: '2026-09-24T10:45:00.000Z',
    active: false,
    stale: false,
    ...overrides
  };
}

function groupOf(
  kind: CollectedFileKind,
  complete: CollectedCompleteFileSet | null,
  pending: CollectedPendingFileSet | null = null
): CollectedFileSetGroup {
  return { kind, complete, pending };
}

function detailGroupOf(
  kind: CollectedFileKind,
  files: { index: number; name: string; bytes: number; originalName?: string }[],
  setId: number
): CollectedFileSetGroupDetail {
  return { kind, complete: { ...completeOf(kind, setId), files, missing: [] }, pending: null };
}

function detailOf(groups: CollectedFileSetGroupDetail[]): CollectedFilesDetail {
  return { groups };
}

describe('buildFileSetGroupViews', () => {
  it('群ごとに kind と view を返し、並びは一覧の群の順', () => {
    const groups = [
      groupOf('images', completeOf('images', 1)),
      groupOf('audio', null, pendingOf('audio', 2))
    ];
    const result = buildFileSetGroupViews(null, groups, NOW);
    expect(result.map((g) => g.kind)).toEqual(['images', 'audio']);
    expect(result[0].view).toMatchObject({ kind: 'ready', names: [] });
    expect(result[1].view).toMatchObject({ kind: 'receiving', received: null });
  });

  it('音声・動画・その他の ready は originalName ?? name の一覧を持つ', () => {
    const files = [
      { index: 0, name: '0001.mp3', bytes: 10, originalName: 'intro.mp3' },
      { index: 1, name: '0002.mp3', bytes: 10 }
    ];
    for (const kind of ['audio', 'video', 'other'] as const) {
      const result = buildFileSetGroupViews(
        detailOf([detailGroupOf(kind, files, 1)]),
        [groupOf(kind, completeOf(kind, 1))],
        NOW
      );
      expect(result[0].view).toMatchObject({ kind: 'ready', names: ['intro.mp3', '0002.mp3'] });
    }
  });

  it('images・text は detail があっても名前の一覧を持たない', () => {
    for (const kind of ['images', 'text'] as const) {
      const result = buildFileSetGroupViews(
        detailOf([detailGroupOf(kind, [{ index: 0, name: '0001.png', bytes: 1 }], 1)]),
        [groupOf(kind, completeOf(kind, 1))],
        NOW
      );
      expect(result[0].view).toMatchObject({ kind: 'ready', names: [], hasPreview: true });
    }
  });

  it('detail に無い kind は summary だけの暫定表示', () => {
    const result = buildFileSetGroupViews(
      detailOf([]),
      [groupOf('video', completeOf('video', 4))],
      NOW
    );
    expect(result[0].view).toMatchObject({ kind: 'ready', hasPreview: false, names: [] });
  });

  it('取り込み済みは imported', () => {
    const imported = completeOf('audio', 1, { imported: { contentId: 5, at: COMPLETED_AT } });
    const result = buildFileSetGroupViews(null, [groupOf('audio', imported)], NOW);
    expect(result[0].view.kind).toBe('imported');
  });
});

describe('collectedRowFileBadges', () => {
  it('表示の順（images → text → video → audio → other）で、どの種類も数を付ける', () => {
    const groups = [
      groupOf('other', completeOf('other', 5, { fileCount: 1 })),
      groupOf('audio', completeOf('audio', 4, { fileCount: 2 })),
      groupOf('images', completeOf('images', 1, { fileCount: 12 })),
      groupOf('video', completeOf('video', 3, { fileCount: 1 }))
    ];
    expect(collectedRowFileBadges(groups)).toEqual([
      { fileKind: 'images', badge: { kind: 'ready', text: '画像12', fileKind: 'images' } },
      { fileKind: 'video', badge: { kind: 'ready', text: '動画1', fileKind: 'video' } },
      { fileKind: 'audio', badge: { kind: 'ready', text: '音声2', fileKind: 'audio' } },
      { fileKind: 'other', badge: { kind: 'ready', text: 'その他1', fileKind: 'other' } }
    ]);
  });

  it('受信中・受信待ち・放置はその kind のまま出し、取り込み済みだけの kind は出さない', () => {
    const imported = completeOf('images', 1, { imported: { contentId: 1, at: COMPLETED_AT } });
    const groups = [
      groupOf('images', imported),
      groupOf('text', null, pendingOf('text', 2, { active: true })),
      groupOf('video', null, pendingOf('video', 3)),
      groupOf('audio', null, pendingOf('audio', 4, { stale: true }))
    ];
    expect(collectedRowFileBadges(groups)).toEqual([
      { fileKind: 'text', badge: { kind: 'receiving' } },
      { fileKind: 'video', badge: { kind: 'waiting' } },
      { fileKind: 'audio', badge: { kind: 'stale' } }
    ]);
  });

  it('群が無ければ空配列', () => {
    expect(collectedRowFileBadges([])).toEqual([]);
  });
});

describe('collectedFileSetFetchKey', () => {
  const base = [
    groupOf('images', completeOf('images', 1)),
    groupOf('audio', completeOf('audio', 2), pendingOf('audio', 3))
  ];

  it('群が無ければ null', () => {
    expect(collectedFileSetFetchKey(7, [])).toBeNull();
  });

  it('同じ内容なら同じ鍵', () => {
    expect(collectedFileSetFetchKey(7, base)).toBe(collectedFileSetFetchKey(7, [...base]));
  });

  it('どれかの束が入れ替わる・取り込まれると変わる', () => {
    const k = collectedFileSetFetchKey(7, base);
    const swapped = [base[0], groupOf('audio', completeOf('audio', 9), pendingOf('audio', 3))];
    const pendingGone = [base[0], groupOf('audio', completeOf('audio', 2))];
    const imported = [
      groupOf('images', completeOf('images', 1, { imported: { contentId: 1, at: 'T' } })),
      base[1]
    ];
    expect(collectedFileSetFetchKey(7, swapped)).not.toBe(k);
    expect(collectedFileSetFetchKey(7, pendingGone)).not.toBe(k);
    expect(collectedFileSetFetchKey(7, imported)).not.toBe(k);
    expect(collectedFileSetFetchKey(8, base)).not.toBe(k);
  });
});

describe('isStillReceivingByKind', () => {
  const started = [
    groupOf('video', null, pendingOf('video', 3, { active: true })),
    groupOf('audio', null, pendingOf('audio', 4, { active: true }))
  ];

  function fresh(
    pairs: { kind: CollectedFileKind; setId: number; active: boolean }[]
  ): CollectedFilesDetail {
    return {
      groups: pairs.map((p) => ({
        kind: p.kind,
        complete: null,
        pending: {
          ...pendingOf(p.kind, p.setId, { active: p.active }),
          received: 1,
          receivedBytes: 1
        }
      }))
    };
  }

  it('通信中だった kind が全部、同じ束のまま通信中なら true', () => {
    expect(
      isStillReceivingByKind(
        started,
        fresh([
          { kind: 'video', setId: 3, active: true },
          { kind: 'audio', setId: 4, active: true }
        ])
      )
    ).toBe(true);
  });

  it('1 つでも止まる・入れ替わる・消えると false', () => {
    expect(
      isStillReceivingByKind(
        started,
        fresh([
          { kind: 'video', setId: 3, active: true },
          { kind: 'audio', setId: 4, active: false }
        ])
      )
    ).toBe(false);
    expect(
      isStillReceivingByKind(
        started,
        fresh([
          { kind: 'video', setId: 3, active: true },
          { kind: 'audio', setId: 8, active: true }
        ])
      )
    ).toBe(false);
    expect(
      isStillReceivingByKind(started, fresh([{ kind: 'video', setId: 3, active: true }]))
    ).toBe(false);
  });

  it('通信中の kind が無かったなら false', () => {
    expect(isStillReceivingByKind([groupOf('images', completeOf('images', 1))], detailOf([]))).toBe(
      false
    );
  });
});

describe('collectedCreateBlock', () => {
  it('通信中の pending があれば receiving（他種が完了済みでも）', () => {
    expect(
      collectedCreateBlock([
        groupOf('images', completeOf('images', 1)),
        groupOf('video', null, pendingOf('video', 2, { active: true }))
      ])
    ).toBe('receiving');
  });

  it('完了済みと pending（通信なし）の並走は waiting', () => {
    expect(
      collectedCreateBlock([groupOf('images', completeOf('images', 1), pendingOf('images', 2))])
    ).toBe('waiting');
  });

  it('active と waiting が混在したら receiving', () => {
    expect(
      collectedCreateBlock([
        groupOf('images', null, pendingOf('images', 1)),
        groupOf('video', null, pendingOf('video', 2, { active: true }))
      ])
    ).toBe('receiving');
  });

  it('pending が無い / stale だけなら null', () => {
    expect(collectedCreateBlock([])).toBeNull();
    expect(collectedCreateBlock([groupOf('images', completeOf('images', 1))])).toBeNull();
    expect(
      collectedCreateBlock([groupOf('images', null, pendingOf('images', 1, { stale: true }))])
    ).toBeNull();
  });
});
