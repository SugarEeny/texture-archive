import { describe, expect, it } from 'vitest';
import { isSafeHref, parseTaRef } from '../../../src/utils/markdown/taRef';
import { buildRebuildLayout } from '../slotRebuild';
import {
  buildRefRemap,
  rewriteRebuiltRefs,
  type RebuildSnapshot,
  type RefRemap
} from './followRebuiltRefs';
import { formatRemovedRef, isRemovedRef } from './removedRefs';

const remap = (
  pages: [number, number | null][] = [],
  files: [number, number | null][] = []
): RefRemap => ({
  pages: new Map(pages),
  files: new Map(files)
});
const own = { contentId: 7, includeShort: true };

describe('rewriteRebuiltRefs（純関数）', () => {
  it('削除で詰まった番号を追従し、同時に動くので連鎖しない（2→1・3→2）', () => {
    const md = '![a](ta:page/2) ![b](ta:page/3) ![c](ta:page/1)';
    expect(
      rewriteRebuiltRefs(
        md,
        remap([
          [2, 1],
          [3, 2]
        ]),
        own
      )
    ).toBe('![a](ta:page/1) ![b](ta:page/2) ![c](ta:page/1)');
  });

  it('消えたページは別の画像を指さず ta:removed になる（リンクも同じ）', () => {
    const out = rewriteRebuiltRefs('![a](ta:page/1) [b](ta:page/1)', remap([[1, null]]), own);
    expect(out).toBe('![a](ta:removed/page/1) [b](ta:removed/page/1)');
  });

  it('ta:file/N と ta:content/<この作品>/… も追従する。別の作品の参照は触らない', () => {
    const md =
      '![](ta:file/2) ![](ta:content/7/page/4) ![](ta:content/8/page/4) ![](ta:content/7/file/2)';
    expect(rewriteRebuiltRefs(md, remap([[4, 3]], [[2, null]]), own)).toBe(
      '![](ta:removed/file/2) ![](ta:content/7/page/3) ![](ta:content/8/page/4) ![](ta:removed/content/7/file/2)'
    );
  });

  it('作品自身の記事でなければ短い形 ta:page/N は触らない（ta:content/<id>/… だけ）', () => {
    const md = '![](ta:page/2) ![](ta:content/7/page/2)';
    expect(rewriteRebuiltRefs(md, remap([[2, 1]]), { contentId: 7, includeShort: false })).toBe(
      '![](ta:page/2) ![](ta:content/7/page/1)'
    );
  });

  it('フェンス内・pending・採録の参照・外部 URL は触らない。変わらない番号は入っていない', () => {
    const md =
      '```\n![](ta:page/2)\n```\n![](ta:pending/main/f/a.png) ![](ta:images/2) ![](https://e/2) ![](ta:page/5)';
    expect(rewriteRebuiltRefs(md, remap([[2, 1]]), own)).toBe(md);
  });

  it('消えた印は再実行しても変わらない', () => {
    const md = '![](ta:removed/page/3)';
    expect(rewriteRebuiltRefs(md, remap([[3, 1]]), own)).toBe(md);
  });
});

describe('ta:removed の書式', () => {
  it('format と isRemovedRef が往復し、parseTaRef には解決されず isSafeHref には弾かれる形', () => {
    for (const original of ['ta:page/3', 'ta:file/0', 'ta:content/5/page/9']) {
      const removed = formatRemovedRef(original);
      expect(isRemovedRef(removed)).toBe(true);
      expect(parseTaRef(removed)).toBeNull();
      // フロントは articleUrlTransform で isRemovedRef を通す（通さないと空文字に潰れる）
      expect(isSafeHref(removed)).toBe(false);
    }
    expect(isRemovedRef('ta:removed/page/3?x=1')).toBe(false);
    expect(isRemovedRef('ta:page/3')).toBe(false);
  });
});

describe('buildRefRemap（layout から旧番号 → 新番号）', () => {
  const archive = (cbzNames: string[]): RebuildSnapshot => ({
    contentId: 7,
    mode: 'archive',
    contentTypeId: 'manga',
    files: [{ fileIndex: 0, fileName: 'content.cbz' }],
    cbzNames,
    cbzFileName: 'content.cbz'
  });

  it('cbz: 途中のページを削除すると後ろが詰まり、削除したページは null', () => {
    const old = ['p1.png', 'p2.png', 'p3.png'];
    const keep = [
      { fileIndex: 0, entryName: 'p1.png' },
      { fileIndex: 0, entryName: 'p3.png' }
    ];
    const layout = buildRebuildLayout(
      [{ fileIndex: 0, fileName: 'content.cbz' }],
      keep,
      [],
      'archive',
      'content.cbz'
    );
    const r = buildRefRemap(archive(old), layout);
    expect([...r.pages]).toEqual([
      [2, null],
      [3, 2]
    ]);
  });

  it('cbz: 新規ページを足して数値順で途中に入ると、後ろがずれる', () => {
    const old = ['p1.png', 'p3.png'];
    const keep = [
      { fileIndex: 0, entryName: 'p1.png' },
      { fileIndex: 0, entryName: 'p3.png' }
    ];
    const layout = buildRebuildLayout(
      [{ fileIndex: 0, fileName: 'content.cbz' }],
      keep,
      ['p2.png'],
      'archive',
      'content.cbz'
    );
    expect([...buildRefRemap(archive(old), layout).pages]).toEqual([[2, 3]]);
  });

  it('cbz: layout が空なら cbz は変わらないので写さない', () => {
    expect(buildRefRemap(archive(['a.png']), []).pages.size).toBe(0);
  });

  it('image: 独立ファイルは fileIndex 順の位置がページ。削除で詰まる', () => {
    const files = [
      { fileIndex: 0, fileName: 'a.png' },
      { fileIndex: 1, fileName: 'b.png' },
      { fileIndex: 2, fileName: 'c.png' }
    ];
    const keep = [
      { fileIndex: 0, entryName: null },
      { fileIndex: 2, entryName: null }
    ];
    const layout = buildRebuildLayout(files, keep, [], 'files', null);
    const snap: RebuildSnapshot = {
      contentId: 7,
      mode: 'files',
      contentTypeId: 'image',
      files,
      cbzNames: [],
      cbzFileName: ''
    };
    expect([...buildRefRemap(snap, layout).pages]).toEqual([
      [2, null],
      [3, 2]
    ]);
  });

  it('video: fileIndex が変わる分だけ files に入る（ページは動かさない）', () => {
    const files = [
      { fileIndex: 0, fileName: 'a.mp4' },
      { fileIndex: 1, fileName: 'b.mp4' }
    ];
    const layout = buildRebuildLayout(
      files,
      [{ fileIndex: 1, entryName: null }],
      [],
      'files',
      null
    );
    const snap: RebuildSnapshot = {
      contentId: 7,
      mode: 'files',
      contentTypeId: 'video',
      files,
      cbzNames: [],
      cbzFileName: ''
    };
    const r = buildRefRemap(snap, layout);
    expect([...r.files]).toEqual([
      [0, null],
      [1, 0]
    ]);
    expect(r.pages.size).toBe(0);
  });
});
