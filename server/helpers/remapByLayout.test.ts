// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  remapProgressByLayout,
  remapImageMetaByLayout,
  remapVideoMomentsByLayout,
  collapseDuplicateTargets
} from './remapByLayout';
import type { RebuildLayout } from './slotRebuild';

// ── 共通レイアウト fixture ────────────────────────────────────────────────────
// archive モード: p001→p001(page1), p003→p003(page2, p002削除), new1.jpg→new1.jpg(page3)
// 元名保持方式のため newFileName = 元のエントリ名そのまま
const archiveLayout: RebuildLayout = [
  {
    pageNumber: 1,
    fileIndex: 0,
    entryIndex: 0,
    newFilePath: '1.cbz',
    newFileName: 'p001.jpg',
    source: { kind: 'kept', oldFilePath: '1.cbz', oldFileName: 'p001.jpg' }
  },
  {
    pageNumber: 2,
    fileIndex: 0,
    entryIndex: 1,
    newFilePath: '1.cbz',
    newFileName: 'p003.jpg',
    source: { kind: 'kept', oldFilePath: '1.cbz', oldFileName: 'p003.jpg' }
  },
  {
    pageNumber: 3,
    fileIndex: 0,
    entryIndex: 2,
    newFilePath: '1.cbz',
    newFileName: 'new1.jpg',
    source: { kind: 'new', stagingName: 'new1.jpg' }
  }
];

// files モード: a.png→page1, c.png→page2(b.png削除), new.jpg→page3
const filesLayout: RebuildLayout = [
  {
    pageNumber: 1,
    fileIndex: 0,
    entryIndex: null,
    newFilePath: 'a.png',
    newFileName: null,
    source: { kind: 'kept', oldFilePath: 'a.png', oldFileName: null }
  },
  {
    pageNumber: 2,
    fileIndex: 1,
    entryIndex: null,
    newFilePath: 'c.png',
    newFileName: null,
    source: { kind: 'kept', oldFilePath: 'c.png', oldFileName: null }
  },
  {
    pageNumber: 3,
    fileIndex: 2,
    entryIndex: null,
    newFilePath: 'new.jpg',
    newFileName: null,
    source: { kind: 'new', stagingName: 'new.jpg' }
  }
];

// ── remapProgressByLayout ────────────────────────────────────────────────────

describe('remapProgressByLayout / archive モード', () => {
  it('p003.jpg → 新page2 へ更新、アンカー名は p003.jpg のまま', () => {
    const prog = { id: 1, position: 3, filePath: '1.cbz', fileName: 'p003.jpg', fileIndex: 0 };
    const { updates, deletes } = remapProgressByLayout([prog], archiveLayout);
    expect(updates).toEqual([
      { id: 1, position: 2, filePath: '1.cbz', fileName: 'p003.jpg', fileIndex: 0 }
    ]);
    expect(deletes).toEqual([]);
  });

  it('p002.jpg（削除ページ）→ deletes', () => {
    const prog = { id: 2, position: 2, filePath: '1.cbz', fileName: 'p002.jpg', fileIndex: 0 };
    const { deletes } = remapProgressByLayout([prog], archiveLayout);
    expect(deletes).toEqual([2]);
  });

  it('アンカー null → deletes', () => {
    const prog = { id: 3, position: 1, filePath: null, fileName: null, fileIndex: 0 };
    const { deletes } = remapProgressByLayout([prog], archiveLayout);
    expect(deletes).toEqual([3]);
  });
});

// ── remapImageMetaByLayout ───────────────────────────────────────────────────

describe('remapImageMetaByLayout / archive モード', () => {
  it('p001.jpg → (0, 0, 1.cbz, p001.jpg) に carry（アンカー名変わらず no-op 相当）', () => {
    const meta = { id: 1, fileIndex: 0, entryIndex: 0, filePath: '1.cbz', fileName: 'p001.jpg' };
    const { carries, deletes } = remapImageMetaByLayout([meta], archiveLayout);
    expect(carries).toEqual([
      { id: 1, fileIndex: 0, entryIndex: 0, filePath: '1.cbz', fileName: 'p001.jpg' }
    ]);
    expect(deletes).toEqual([]);
  });

  it('p003.jpg (entryIndex=2) → 新 (0, 1, 1.cbz, p003.jpg) に carry', () => {
    const meta = { id: 2, fileIndex: 0, entryIndex: 2, filePath: '1.cbz', fileName: 'p003.jpg' };
    const { carries, deletes } = remapImageMetaByLayout([meta], archiveLayout);
    expect(carries).toEqual([
      { id: 2, fileIndex: 0, entryIndex: 1, filePath: '1.cbz', fileName: 'p003.jpg' }
    ]);
    expect(deletes).toEqual([]);
  });

  it('p002.jpg（削除ページ）→ deletes', () => {
    const meta = { id: 3, fileIndex: 0, entryIndex: 1, filePath: '1.cbz', fileName: 'p002.jpg' };
    const { deletes } = remapImageMetaByLayout([meta], archiveLayout);
    expect(deletes).toEqual([3]);
  });

  it('アンカー null（旧来行）→ deletes', () => {
    const meta = { id: 4, fileIndex: 0, entryIndex: 0, filePath: null, fileName: null };
    const { deletes } = remapImageMetaByLayout([meta], archiveLayout);
    expect(deletes).toEqual([4]);
  });
});

// ── remapVideoMomentsByLayout ────────────────────────────────────────────────
// files モード専用（動画/音声は複数独立ファイル）
// 突合キー: filePath (= ContentFile.fileName)
// ms（positionStart/entryIndex/position 相当）は保持、fileIndex だけ付け替え

const videoFilesLayout: RebuildLayout = [
  {
    pageNumber: 1,
    fileIndex: 0,
    entryIndex: null,
    newFilePath: 'a.mp4',
    newFileName: null,
    source: { kind: 'kept', oldFilePath: 'a.mp4', oldFileName: null }
  },
  {
    pageNumber: 2,
    fileIndex: 1,
    entryIndex: null,
    newFilePath: 'c.mp4',
    newFileName: null,
    source: { kind: 'kept', oldFilePath: 'c.mp4', oldFileName: null }
  }
  // b.mp4 は削除（layout に含まれない）
];

describe('remapVideoMomentsByLayout / files モード', () => {
  it('kept ファイル: 新 fileIndex に更新され ms は保持される', () => {
    // c.mp4 は元 fileIndex=2 → 新 fileIndex=1
    const rec = { id: 1, fileIndex: 2, filePath: 'c.mp4', fileName: null };
    const { updates, deletes } = remapVideoMomentsByLayout([rec], videoFilesLayout);
    expect(updates).toEqual([{ id: 1, fileIndex: 1, filePath: 'c.mp4', fileName: null }]);
    expect(deletes).toEqual([]);
  });

  it('fileIndex が変わらない kept ファイルは updates に含まれない', () => {
    // a.mp4 は元 fileIndex=0 → 新 fileIndex=0（変化なし）
    const rec = { id: 2, fileIndex: 0, filePath: 'a.mp4', fileName: null };
    const { updates, deletes } = remapVideoMomentsByLayout([rec], videoFilesLayout);
    expect(updates).toEqual([]);
    expect(deletes).toEqual([]);
  });

  it('削除ファイル（b.mp4）の行は deletes に含まれる', () => {
    const rec = { id: 3, fileIndex: 1, filePath: 'b.mp4', fileName: null };
    const { updates, deletes } = remapVideoMomentsByLayout([rec], videoFilesLayout);
    expect(updates).toEqual([]);
    expect(deletes).toEqual([3]);
  });

  it('filePath が null の行は deletes に含まれる', () => {
    const rec = { id: 4, fileIndex: 0, filePath: null, fileName: null };
    const { deletes } = remapVideoMomentsByLayout([rec], videoFilesLayout);
    expect(deletes).toEqual([4]);
  });

  it('複数レコードの混合（kept + 削除）を正しく分類する', () => {
    const recs = [
      { id: 1, fileIndex: 0, filePath: 'a.mp4', fileName: null }, // kept, no-op
      { id: 2, fileIndex: 1, filePath: 'b.mp4', fileName: null }, // deleted
      { id: 3, fileIndex: 2, filePath: 'c.mp4', fileName: null } // kept, shift 2→1
    ];
    const { updates, deletes } = remapVideoMomentsByLayout(recs, videoFilesLayout);
    expect(deletes).toEqual([2]);
    expect(updates).toEqual([{ id: 3, fileIndex: 1, filePath: 'c.mp4', fileName: null }]);
  });
});

// ── 突合セマンティクスの特性テスト（リファクタ前の挙動を固定） ──────────────

describe('findInLayout 突合セマンティクス（特性テスト）', () => {
  it('同一 oldFileName+oldFilePath の kept エントリが複数ある場合は先頭がマッチする', () => {
    const dupLayout: RebuildLayout = [
      {
        pageNumber: 1,
        fileIndex: 0,
        entryIndex: 0,
        newFilePath: '1.cbz',
        newFileName: 'dup.jpg',
        source: { kind: 'kept', oldFilePath: '1.cbz', oldFileName: 'dup.jpg' }
      },
      {
        pageNumber: 5,
        fileIndex: 0,
        entryIndex: 4,
        newFilePath: '1.cbz',
        newFileName: 'dup_2.jpg',
        source: { kind: 'kept', oldFilePath: '1.cbz', oldFileName: 'dup.jpg' }
      }
    ];
    const meta = { id: 1, fileIndex: 0, entryIndex: 2, filePath: '1.cbz', fileName: 'dup.jpg' };
    const { carries, deletes } = remapImageMetaByLayout([meta], dupLayout);
    // 先頭エントリ（entryIndex=0）が勝つ
    expect(carries).toEqual([
      { id: 1, fileIndex: 0, entryIndex: 0, filePath: '1.cbz', fileName: 'dup.jpg' }
    ]);
    expect(deletes).toEqual([]);
  });

  it('archive モード相当（fileName あり）で filePath=null のレコードはマッチせず削除される', () => {
    const meta = { id: 2, fileIndex: 0, entryIndex: 0, filePath: null, fileName: 'p001.jpg' };
    const { carries, deletes } = remapImageMetaByLayout([meta], archiveLayout);
    expect(carries).toEqual([]);
    expect(deletes).toEqual([2]);
  });
});

describe('remapImageMetaByLayout / files モード', () => {
  it('a.png (fileIndex=0) → no-op (carries with same values)', () => {
    const meta = { id: 10, fileIndex: 0, entryIndex: null, filePath: 'a.png', fileName: null };
    const { carries, deletes } = remapImageMetaByLayout([meta], filesLayout);
    expect(carries).toEqual([
      { id: 10, fileIndex: 0, entryIndex: null, filePath: 'a.png', fileName: null }
    ]);
    expect(deletes).toEqual([]);
  });

  it('c.png (fileIndex=2) → 新 fileIndex=1', () => {
    const meta = { id: 11, fileIndex: 2, entryIndex: null, filePath: 'c.png', fileName: null };
    const { carries, deletes } = remapImageMetaByLayout([meta], filesLayout);
    expect(carries).toEqual([
      { id: 11, fileIndex: 1, entryIndex: null, filePath: 'c.png', fileName: null }
    ]);
    expect(deletes).toEqual([]);
  });

  it('b.png（削除ファイル）→ deletes', () => {
    const meta = { id: 12, fileIndex: 1, entryIndex: null, filePath: 'b.png', fileName: null };
    const { deletes } = remapImageMetaByLayout([meta], filesLayout);
    expect(deletes).toEqual([12]);
  });
});

// ── collapseDuplicateTargets ─────────────────────────────────────────────────
// applyImageMetaRemapDb / applyPageAnnotationRemap / applyPageAttributeRemap で
// 共通に使う「同一ターゲットへの carry を先頭優先で畳み込む」純関数

describe('collapseDuplicateTargets', () => {
  it('重複なし: 全 carry がそのまま通り、deletes も変化しない', () => {
    const carries = [
      { id: 1, fileIndex: 0, entryIndex: 0 },
      { id: 2, fileIndex: 0, entryIndex: 1 }
    ];
    const result = collapseDuplicateTargets(carries, [99]);
    expect(result.carries).toEqual(carries);
    expect(result.deletes).toEqual([99]);
  });

  it('2件が同じターゲット: 先頭が carry に残り、後続は deletes に回る', () => {
    const carries = [
      { id: 1, fileIndex: 0, entryIndex: 0 },
      { id: 2, fileIndex: 0, entryIndex: 0 } // id:1 と同一ターゲット
    ];
    const result = collapseDuplicateTargets(carries, []);
    expect(result.carries).toEqual([{ id: 1, fileIndex: 0, entryIndex: 0 }]);
    expect(result.deletes).toEqual([2]);
  });

  it('既存の delete と、ターゲット重複による追加 delete が両方とも保持される', () => {
    // rawDeletes（未マッチで既に削除確定の行）に、collapse で新たに生じた delete が
    // 追記される。既存の delete を上書き・欠落させない
    const carries = [
      { id: 1, fileIndex: 0, entryIndex: 0 },
      { id: 2, fileIndex: 0, entryIndex: 0 } // id:1 と同一ターゲット → collapse で削除側へ
    ];
    const result = collapseDuplicateTargets(carries, [99]);
    expect(result.carries).toEqual([{ id: 1, fileIndex: 0, entryIndex: 0 }]);
    expect(result.deletes).toEqual([99, 2]);
  });

  it('空: 入力が空なら空を返す', () => {
    const result = collapseDuplicateTargets([], []);
    expect(result.carries).toEqual([]);
    expect(result.deletes).toEqual([]);
  });
});
