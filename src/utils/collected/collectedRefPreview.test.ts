import { describe, expect, it } from 'vitest';
import type { ArticleRefRow } from './articleRefFate';
import { resolveCollectedRefPreview } from './collectedRefPreview';
import type { CollectedDialogFileSet } from './collectedTypes';

function set(over: Partial<CollectedDialogFileSet> = {}): CollectedDialogFileSet {
  return {
    collectedId: 7,
    setId: 1,
    kind: 'images',
    fileCount: 3,
    totalBytes: 100,
    status: 'ready',
    ...over
  };
}
function row(over: Partial<ArticleRefRow> = {}): ArticleRefRow {
  return {
    kind: 'images',
    fileCount: 3,
    checked: true,
    isMain: true,
    status: 'ready',
    setId: 1,
    variantNumber: null,
    ...over
  };
}

describe('resolveCollectedRefPreview', () => {
  it('ready の images / audio / video は kind 付きの 0 始まり URL', () => {
    expect(resolveCollectedRefPreview({ kind: 'images', position: 2 }, [set()])).toEqual({
      src: '/api/inbox/collected/7/files/1?kind=images',
      reason: 'ready',
      dropped: false
    });
    for (const kind of ['audio', 'video'] as const) {
      const r = resolveCollectedRefPreview({ kind, position: 1 }, [set({ kind })]);
      expect(r.src).toMatch(new RegExp(`/files/0\\?kind=${kind}$`));
    }
  });

  it('受信中・取り込み済み・other・束なし・範囲外・sets 無しは src null で理由が分かれる', () => {
    const at = (s: CollectedDialogFileSet[] | undefined, kind = 'images' as const, position = 1) =>
      resolveCollectedRefPreview({ kind, position }, s);
    expect(at([set({ status: 'receiving' })])).toMatchObject({ src: null, reason: 'receiving' });
    expect(at([set({ status: 'imported' })])).toMatchObject({ src: null, reason: 'imported' });
    expect(
      resolveCollectedRefPreview({ kind: 'other', position: 1 }, [set({ kind: 'other' })])
    ).toMatchObject({ src: null, reason: 'unsupported' });
    expect(at([])).toMatchObject({ src: null, reason: 'missing' });
    expect(at([set()], 'images', 4)).toMatchObject({ src: null, reason: 'missing' });
    expect(at([set()], 'images', 3).reason).toBe('ready');
    expect(at(undefined)).toMatchObject({ src: null, reason: 'missing' });
  });

  it('dropped は rows を渡したときだけ。OFF の ready 束は src ありで dropped', () => {
    const ref = { kind: 'images', position: 1 } as const;
    const off = [row({ checked: false, isMain: false })];
    expect(resolveCollectedRefPreview(ref, [set()], off)).toMatchObject({
      reason: 'ready',
      dropped: true
    });
    expect(resolveCollectedRefPreview(ref, [set()])).toMatchObject({ dropped: false });
    expect(resolveCollectedRefPreview(ref, [set()], [row()]).dropped).toBe(false);
  });

  it('範囲外・束なしは rows があっても dropped にしない（missing）', () => {
    expect(
      resolveCollectedRefPreview({ kind: 'images', position: 9 }, [set()], [row()]).dropped
    ).toBe(false);
  });

  it('fileNames でその位置が psd / clip なら rendered（src なし・形式ラベル付き）', () => {
    const sets = [set({ fileNames: ['0001.png', '0002.psd', '0003.CLIP'] })];
    const at = (position: number) => resolveCollectedRefPreview({ kind: 'images', position }, sets);
    expect(at(1).reason).toBe('ready');
    expect(at(2)).toMatchObject({ src: null, reason: 'rendered', formatLabel: 'PSD' });
    expect(at(3)).toMatchObject({ src: null, reason: 'rendered', formatLabel: 'CLIP' });
  });

  it('fileNames が無ければ ready のまま（/inbox の要約から作った束）', () => {
    expect(resolveCollectedRefPreview({ kind: 'images', position: 1 }, [set()]).reason).toBe(
      'ready'
    );
  });
});
