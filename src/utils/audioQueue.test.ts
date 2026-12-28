import { describe, it, expect } from 'vitest';
import {
  queueItemsFromDetail,
  queueItemsFromCard,
  queueTrackFromCard,
  appendUnique,
  moveQueueItem,
  removeQueueItem,
  removeContentTracks,
  findContentIndex,
  isMixedQueue,
  buildAudioFileUrl,
  type AudioQueueItem,
  playQueueKindOf,
  findPlayableIndex,
  queueRowId
} from './audioQueue';

function item(
  contentId: number,
  fileIndex: number,
  over?: Partial<AudioQueueItem>
): AudioQueueItem {
  return {
    contentId,
    fileIndex,
    kind: 'audio',
    fileName: `${contentId}-${fileIndex}.mp3`,
    durationMs: 60000,
    contentTitle: `作品${contentId}`,
    thumbnailUrl: `/thumb/${contentId}.jpg`,
    ...over
  };
}

describe('元の名前（originalName）を運ぶ。鍵は fileName のまま', () => {
  const detail = {
    id: 7,
    title: 'アルバムA',
    contentTypeId: 'audio',
    thumbnailUrl: null,
    updatedAt: '2026-07-01T00:00:00Z',
    files: [
      { fileIndex: 0, fileName: '0001.mp3', originalName: '夜明け.mp3', length: 1, fileSize: null }
    ]
  };

  it('詳細から作るキュー項目は originalName を持ち、fileName は保存名のまま', () => {
    const [i] = queueItemsFromDetail(detail);
    expect(i.originalName).toBe('夜明け.mp3');
    expect(i.fileName).toBe('0001.mp3');
  });

  it('カードから作るキュー項目も同様', () => {
    const [i] = queueItemsFromCard({
      id: 7,
      contentTypeId: 'audio',
      thumbnailUrl: null,
      title: 'A',
      progressPercent: null,
      positionPercent: null,
      isCompleted: false,
      lastReadPosition: null,
      lastReadFileIndex: null,
      currentFileLength: null,
      fileCount: 1,
      files: [
        {
          fileIndex: 0,
          fileName: '0001.mp3',
          originalName: '夜明け.mp3',
          length: 1,
          position: null,
          isFinished: false
        }
      ]
    });
    expect(i.originalName).toBe('夜明け.mp3');
    expect(i.fileName).toBe('0001.mp3');
  });
});

describe('queueItemsFromDetail', () => {
  it('ContentDetail の files からキューアイテムを作る', () => {
    const items = queueItemsFromDetail({
      id: 7,
      title: 'アルバムA',
      contentTypeId: 'audio',
      thumbnailUrl: '/thumb/7.jpg',
      updatedAt: '2026-07-01T00:00:00Z',
      files: [
        { fileIndex: 0, fileName: '01.mp3', length: 180000, fileSize: null },
        { fileIndex: 1, fileName: '02.mp3', length: 200000, fileSize: null }
      ]
    });
    expect(items).toEqual([
      {
        contentId: 7,
        fileIndex: 0,
        kind: 'audio',
        fileName: '01.mp3',
        durationMs: 180000,
        contentTitle: 'アルバムA',
        thumbnailUrl: '/thumb/7.jpg',
        version: '2026-07-01T00:00:00Z'
      },
      {
        contentId: 7,
        fileIndex: 1,
        kind: 'audio',
        fileName: '02.mp3',
        durationMs: 200000,
        contentTitle: 'アルバムA',
        thumbnailUrl: '/thumb/7.jpg',
        version: '2026-07-01T00:00:00Z'
      }
    ]);
  });

  it('トラックメタデータをキューアイテムへ写す', () => {
    const items = queueItemsFromDetail({
      id: 7,
      title: 'アルバムA',
      contentTypeId: 'audio',
      thumbnailUrl: null,
      updatedAt: '2026-07-01T00:00:00Z',
      files: [
        {
          fileIndex: 0,
          fileName: '01.mp3',
          length: 180000,
          fileSize: null,
          trackTitle: '星の航路',
          trackArtist: '佐藤ひとし',
          albumName: 'ナイトフライト'
        }
      ]
    });
    expect(items[0]).toMatchObject({
      trackTitle: '星の航路',
      trackArtist: '佐藤ひとし',
      albumName: 'ナイトフライト'
    });
  });
});

describe('queueItemsFromCard', () => {
  it('CardActiveItem の files からキューアイテムを作る', () => {
    const items = queueItemsFromCard(
      {
        id: 3,
        contentTypeId: 'audio',
        thumbnailUrl: '/thumb/3.jpg',
        title: 'アルバムB',
        progressPercent: null,
        positionPercent: null,
        isCompleted: false,
        lastReadPosition: null,
        lastReadFileIndex: null,
        currentFileLength: null,
        fileCount: 1,
        files: [
          { fileIndex: 0, fileName: 'track.mp3', length: 90000, position: null, isFinished: false }
        ]
      },
      '2026-07-02T00:00:00Z'
    );
    expect(items).toEqual([
      {
        contentId: 3,
        fileIndex: 0,
        kind: 'audio',
        fileName: 'track.mp3',
        durationMs: 90000,
        contentTitle: 'アルバムB',
        thumbnailUrl: '/thumb/3.jpg',
        version: '2026-07-02T00:00:00Z'
      }
    ]);
  });

  it('カードの files が持つ曲名・アーティストをキューアイテムへ写す（アルバム名は一覧に無いので undefined）', () => {
    const items = queueItemsFromCard({
      id: 3,
      contentTypeId: 'audio',
      thumbnailUrl: null,
      title: 'アルバムB',
      progressPercent: null,
      positionPercent: null,
      isCompleted: false,
      lastReadPosition: null,
      lastReadFileIndex: null,
      currentFileLength: null,
      fileCount: 1,
      files: [
        {
          fileIndex: 0,
          fileName: 'track.mp3',
          length: 90000,
          position: null,
          isFinished: false,
          trackTitle: '夜明けの窓',
          trackArtist: '鈴木みなと'
        }
      ]
    });
    expect(items[0]).toMatchObject({ trackTitle: '夜明けの窓', trackArtist: '鈴木みなと' });
    expect(items[0].albumName).toBeUndefined();
  });
});

describe('queueTrackFromCard', () => {
  const cardItem = {
    id: 3,
    contentTypeId: 'audio',
    thumbnailUrl: '/thumb/3.jpg',
    title: 'アルバムB',
    progressPercent: null,
    positionPercent: null,
    isCompleted: false,
    lastReadPosition: null,
    lastReadFileIndex: null,
    currentFileLength: null,
    fileCount: 2,
    files: [
      { fileIndex: 0, fileName: '01.mp3', length: 90000, position: null, isFinished: false },
      { fileIndex: 1, fileName: '02.mp3', length: 120000, position: null, isFinished: false }
    ]
  };

  it('指定 fileIndex のトラックだけを 1 件返す', () => {
    const items = queueTrackFromCard(cardItem, 1, '2026-07-02T00:00:00Z');
    expect(items).toEqual([
      {
        contentId: 3,
        fileIndex: 1,
        kind: 'audio',
        fileName: '02.mp3',
        durationMs: 120000,
        contentTitle: 'アルバムB',
        thumbnailUrl: '/thumb/3.jpg',
        version: '2026-07-02T00:00:00Z'
      }
    ]);
  });

  it('存在しない fileIndex では空配列を返す', () => {
    expect(queueTrackFromCard(cardItem, 5)).toEqual([]);
  });
});

describe('appendUnique', () => {
  it('末尾に追加し、contentId+fileIndex 重複はスキップする', () => {
    const queue = [item(1, 0), item(1, 1)];
    const result = appendUnique(queue, [item(1, 1), item(2, 0)]);
    expect(result.map((i) => [i.contentId, i.fileIndex])).toEqual([
      [1, 0],
      [1, 1],
      [2, 0]
    ]);
  });

  it('追加が全て重複なら元の配列をそのまま返す（再レンダー抑制）', () => {
    const queue = [item(1, 0)];
    expect(appendUnique(queue, [item(1, 0)])).toBe(queue);
  });
});

describe('moveQueueItem', () => {
  const queue = [item(1, 0), item(1, 1), item(2, 0), item(2, 1)];

  it('from → to へ移動する', () => {
    const { queue: moved } = moveQueueItem(queue, 0, 2, 0);
    expect(moved.map((i) => [i.contentId, i.fileIndex])).toEqual([
      [1, 1],
      [2, 0],
      [1, 0],
      [2, 1]
    ]);
  });

  it('再生中トラック自体を移動すると currentIndex が追従する', () => {
    expect(moveQueueItem(queue, 1, 3, 1).currentIndex).toBe(3);
  });

  it('再生中より前 → 後ろへ移動で currentIndex が 1 減る', () => {
    expect(moveQueueItem(queue, 0, 3, 2).currentIndex).toBe(1);
  });

  it('再生中より後ろ → 前へ移動で currentIndex が 1 増える', () => {
    expect(moveQueueItem(queue, 3, 0, 2).currentIndex).toBe(3);
  });

  it('移動が再生中に影響しない場合 currentIndex は不変', () => {
    expect(moveQueueItem(queue, 2, 3, 0).currentIndex).toBe(0);
  });

  it('範囲外 index は変更なしで返す', () => {
    const result = moveQueueItem(queue, -1, 2, 0);
    expect(result.queue).toBe(queue);
    expect(result.currentIndex).toBe(0);
  });
});

describe('removeQueueItem', () => {
  const queue = [item(1, 0), item(1, 1), item(2, 0)];

  it('再生中より前を削除すると currentIndex が 1 減る', () => {
    const result = removeQueueItem(queue, 0, 2);
    expect(result.queue.length).toBe(2);
    expect(result.currentIndex).toBe(1);
  });

  it('再生中自体を削除すると同じ index（次のトラック）を指す', () => {
    expect(removeQueueItem(queue, 1, 1).currentIndex).toBe(1);
  });

  it('末尾の再生中を削除すると 1 つ前に戻る', () => {
    expect(removeQueueItem(queue, 2, 2).currentIndex).toBe(1);
  });

  it('最後の 1 件を削除すると空キュー + currentIndex=-1', () => {
    const result = removeQueueItem([item(1, 0)], 0, 0);
    expect(result.queue).toEqual([]);
    expect(result.currentIndex).toBe(-1);
  });
});

describe('removeContentTracks', () => {
  const queue = [item(1, 0), item(2, 0), item(2, 1), item(3, 0)];

  it('指定作品のトラックを全て除去する', () => {
    const result = removeContentTracks(queue, [2], 0);
    expect(result.queue).toEqual([item(1, 0), item(3, 0)]);
    expect(result.currentIndex).toBe(0);
  });

  it('再生中より前の作品が消えると currentIndex が詰まる', () => {
    expect(removeContentTracks(queue, [1], 3).currentIndex).toBe(2);
  });

  it('再生中の作品自体が消えると同じ index（次のトラック）を指す', () => {
    const result = removeContentTracks(queue, [2], 1);
    expect(result.queue).toEqual([item(1, 0), item(3, 0)]);
    expect(result.currentIndex).toBe(1);
  });

  it('末尾の再生中が消えると残ったキューの末尾を指す', () => {
    expect(removeContentTracks(queue, [3], 3).currentIndex).toBe(2);
  });

  it('全て消えると空キュー + currentIndex=-1', () => {
    const result = removeContentTracks(queue, [1, 2, 3], 2);
    expect(result.queue).toEqual([]);
    expect(result.currentIndex).toBe(-1);
  });

  it('該当が無ければ元の配列をそのまま返す（再レンダー抑止）', () => {
    const result = removeContentTracks(queue, [99], 1);
    expect(result.queue).toBe(queue);
    expect(result.currentIndex).toBe(1);
  });
});

describe('findContentIndex', () => {
  const queue = [item(1, 0), item(2, 0), item(2, 1)];

  it('contentId の最初のトラック位置を返す', () => {
    expect(findContentIndex(queue, 2)).toBe(1);
  });

  it('fileIndex 指定でそのトラック位置を返す', () => {
    expect(findContentIndex(queue, 2, 1)).toBe(2);
  });

  it('見つからなければ -1', () => {
    expect(findContentIndex(queue, 9)).toBe(-1);
    expect(findContentIndex(queue, 2, 9)).toBe(-1);
  });
});

describe('isMixedQueue', () => {
  it('複数 contentId が混在していれば true', () => {
    expect(isMixedQueue([item(1, 0), item(2, 0)])).toBe(true);
  });

  it('単一作品のみなら false', () => {
    expect(isMixedQueue([item(1, 0), item(1, 1)])).toBe(false);
  });

  it('空キューは false', () => {
    expect(isMixedQueue([])).toBe(false);
  });
});

describe('buildAudioFileUrl', () => {
  it('fileIndex 付き URL を組む', () => {
    expect(buildAudioFileUrl(7, 2)).toBe('/api/contents/7/audio/file?fileIndex=2');
  });

  it('version 指定で v= を付与する（URL エンコード）', () => {
    expect(buildAudioFileUrl(7, 0, '2026-07-01T00:00:00Z')).toBe(
      '/api/contents/7/audio/file?fileIndex=0&v=2026-07-01T00%3A00%3A00Z'
    );
  });
});

describe('playQueueKindOf', () => {
  /**
   * どちらの再生装置へ流すかは contentTypeId から導く。判定の単一情報源は
   * contentTypeGroups で、ここに新しい判定関数を増やさない。
   */
  it.each([
    ['audio', 'audio'],
    ['voice', 'audio'],
    ['video', 'video']
  ])('%s は kind=%s', (contentTypeId, expected) => {
    expect(playQueueKindOf(contentTypeId)).toBe(expected);
  });

  // 再生できない形式が呼び出し側のガードをすり抜けても、動画装置へは流さない
  it.each([['manga'], ['cg'], ['novel'], ['game'], [undefined]])(
    '%s のような非再生形式は audio へ倒す',
    (contentTypeId) => {
      expect(playQueueKindOf(contentTypeId as string | undefined)).toBe('audio');
    }
  );
});

describe('kind の導出', () => {
  it('動画作品の詳細からは kind=video のアイテムを作る', () => {
    const items = queueItemsFromDetail({
      id: 9,
      title: '動画作品',
      contentTypeId: 'video',
      thumbnailUrl: null,
      updatedAt: '2026-08-30T00:00:00Z',
      files: [{ fileIndex: 0, fileName: 'a.mp4', length: 1000, fileSize: null }]
    });
    expect(items.map((i) => i.kind)).toEqual(['video']);
  });

  it('ボイス作品のカードからは kind=audio のアイテムを作る', () => {
    const items = queueItemsFromCard({
      id: 4,
      title: 'ボイス',
      contentTypeId: 'voice',
      thumbnailUrl: null,
      files: [{ fileIndex: 0, fileName: 'a.mp3', length: 1000 }]
    } as Parameters<typeof queueItemsFromCard>[0]);
    expect(items.map((i) => i.kind)).toEqual(['audio']);
  });
});

describe('findPlayableIndex', () => {
  const q = (missing: boolean[]) => missing.map((m, i) => item(1, i, m ? { missing: true } : {}));

  it('前方向で最初の再生できる位置を返す', () => {
    expect(findPlayableIndex(q([false, true, false]), 1, 1)).toBe(2);
  });

  it('後方向でも探せる', () => {
    expect(findPlayableIndex(q([false, true, true]), 2, -1)).toBe(0);
  });

  it('自分自身が再生できるならその位置', () => {
    expect(findPlayableIndex(q([false, false]), 0, 1)).toBe(0);
  });

  // 全部欠番のキューで自動前進が無限ループしないための番人
  it('全部欠番なら -1', () => {
    expect(findPlayableIndex(q([true, true]), 0, 1)).toBe(-1);
  });

  it('範囲外から始めても -1', () => {
    expect(findPlayableIndex(q([false]), 5, 1)).toBe(-1);
    expect(findPlayableIndex(q([false]), -1, -1)).toBe(-1);
  });
});

describe('queueRowId', () => {
  /**
   * dnd-kit の sortable id と重複判定の唯一の出典。以前は appendUnique・
   * SortableContext・useSortable がそれぞれ同じ文字列を独立に組んでおり、片方だけ
   * 変えると onDragEnd の indexOf が -1 を返して**例外もログも出ないまま並べ替えが
   * 効かなくなる**。
   */
  it('contentId と fileIndex で一意になる', () => {
    expect(queueRowId(item(7, 2))).toBe('7:2');
    expect(queueRowId(item(7, 3))).not.toBe(queueRowId(item(7, 2)));
    expect(queueRowId(item(8, 2))).not.toBe(queueRowId(item(7, 2)));
  });

  // version（キャッシュバスト鍵）や kind は含めない。含めると同じトラックが
  // 別行として扱われ、appendUnique の重複判定が効かなくなる
  it('version と kind は含めない', () => {
    expect(queueRowId(item(7, 0, { version: 'v1' }))).toBe(
      queueRowId(item(7, 0, { version: 'v2' }))
    );
    expect(queueRowId(item(7, 0, { kind: 'video' }))).toBe(
      queueRowId(item(7, 0, { kind: 'audio' }))
    );
  });
});
