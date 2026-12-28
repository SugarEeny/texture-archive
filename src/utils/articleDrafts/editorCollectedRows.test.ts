import { describe, it, expect } from 'vitest';
import { createMockCollectedSlotFiles, createMockFileSlot } from '../../test-utils/mockFileSlot';
import { articleRefFate, parseCollectedRef } from '../collected/articleRefFate';
import type { CollectedDialogFileSet } from '../collected/collectedTypes';
import { buildEditorCollectedRows } from './editorCollectedRows';

const set = (over: Partial<CollectedDialogFileSet> = {}): CollectedDialogFileSet => ({
  collectedId: 1,
  setId: 1,
  kind: 'images',
  fileCount: 3,
  totalBytes: 300,
  status: 'ready',
  ...over
});

describe('buildEditorCollectedRows', () => {
  it('スロットに載っている束は checked の行。本体のスロットは isMain、差分は番号つき', () => {
    const rows = buildEditorCollectedRows([
      createMockFileSlot({
        id: 'main',
        type: 'main',
        collectedFiles: createMockCollectedSlotFiles({ setId: 1, kind: 'images', fileCount: 3 })
      }),
      createMockFileSlot({ id: 'v0', type: 'variant' }),
      createMockFileSlot({
        id: 'v1',
        type: 'variant',
        collectedFiles: createMockCollectedSlotFiles({ setId: 2, kind: 'audio', fileCount: 2 })
      })
    ]);
    expect(rows).toEqual([
      {
        kind: 'images',
        fileCount: 3,
        checked: true,
        isMain: true,
        status: 'ready',
        setId: 1,
        variantNumber: null
      },
      {
        kind: 'audio',
        fileCount: 2,
        checked: true,
        isMain: false,
        status: 'ready',
        setId: 2,
        variantNumber: 2
      }
    ]);
  });

  it('採録にあるがスロットに載っていない束（外した）は checked: false の行になる', () => {
    const rows = buildEditorCollectedRows(
      [createMockFileSlot({ id: 'main', type: 'main' })],
      [set({ setId: 7, kind: 'images', fileCount: 4, status: 'ready' })]
    );
    expect(rows).toEqual([
      {
        kind: 'images',
        fileCount: 4,
        checked: false,
        isMain: false,
        status: 'ready',
        setId: 7,
        variantNumber: null
      }
    ]);
    // 参照の運命: 外した束は「取り込まれない（off）」
    const ref = parseCollectedRef('ta:images/2')!;
    expect(articleRefFate(ref, rows)).toMatchObject({ fate: 'dropped', reason: 'off' });
  });

  it('載っている束の行を二重に作らず、載せれば参照は本体へ繋がる', () => {
    const rows = buildEditorCollectedRows(
      [
        createMockFileSlot({
          id: 'main',
          type: 'main',
          collectedFiles: createMockCollectedSlotFiles({ setId: 7, kind: 'images', fileCount: 4 })
        })
      ],
      [set({ setId: 7, kind: 'images', fileCount: 4 })]
    );
    expect(rows).toHaveLength(1);
    expect(articleRefFate(parseCollectedRef('ta:images/4')!, rows)).toBe('main');
    // 範囲外は繋がらない
    expect(articleRefFate(parseCollectedRef('ta:images/5')!, rows)).toBe('missing');
  });

  it('束が無ければ空（編集ページのように sets も無い場合）', () => {
    expect(buildEditorCollectedRows([createMockFileSlot()])).toEqual([]);
  });
});
