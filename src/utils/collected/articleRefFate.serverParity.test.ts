// articleRefFate の「繋がる」判定が、サーバーの resolveCollectedRef と一致することを表で確かめる
import { describe, expect, it } from 'vitest';
import {
  resolveCollectedRef,
  type ResolveContext
} from '../../../server/helpers/contentArticle/resolveCollectedRef';
import type { CollectedRef } from '../../../server/helpers/contentArticle/collectedRefs';
import { articleRefFate, isConnectedFate, type ArticleRefRow } from './articleRefFate';

const ARTICLE_ID = 1;
const VARIANT_ID = 2;

/** 取り込み後の状態を行から作る: 本体 → 記事の作品、差分 → 同じ家族の別の作品。OFF / 受信中 / 取り込み済みは取り込まれない */
function ctxOf(rows: readonly ArticleRefRow[]): ResolveContext {
  const sets = new Map<string, { fileCount: number; importedContentId: number }>();
  const filesByContent = new Map<number, { fileName: string | null; fileIndex: number }[]>();
  for (const r of rows) {
    if (r.status !== 'ready' || !r.checked) continue;
    const target = r.isMain ? ARTICLE_ID : VARIANT_ID;
    sets.set(r.kind, { fileCount: r.fileCount, importedContentId: target });
    const files = filesByContent.get(target) ?? [];
    for (let i = 0; i < r.fileCount; i++) {
      files.push({ fileName: `${String(i + 1).padStart(4, '0')}.bin`, fileIndex: files.length });
    }
    filesByContent.set(target, files);
  }
  return {
    articleContentId: ARTICLE_ID,
    familyContentIds: new Set([VARIANT_ID]),
    sets,
    filesByContent
  };
}

const base: ArticleRefRow = {
  kind: 'images',
  fileCount: 3,
  checked: true,
  isMain: true,
  status: 'ready',
  setId: 1,
  variantNumber: null
};

const ROW_CASES: [string, ArticleRefRow[]][] = [
  ['本体', [base]],
  ['差分', [{ ...base, isMain: false, variantNumber: 1 }]],
  ['OFF', [{ ...base, checked: false, isMain: false }]],
  ['受信中', [{ ...base, status: 'receiving', checked: false, isMain: false }]],
  ['取り込み済み', [{ ...base, status: 'imported', checked: false, isMain: false }]],
  ['束なし', []],
  [
    '画像が本体・音声が差分',
    [base, { ...base, kind: 'audio', setId: 2, isMain: false, variantNumber: 1 }]
  ]
];

const REFS: CollectedRef[] = (['images', 'audio', 'video', 'other'] as const).flatMap((kind) =>
  [1, 3, 4].map((position) => ({ kind, position }))
);

describe('articleRefFate とサーバーの resolveCollectedRef の一致', () => {
  for (const [name, rows] of ROW_CASES) {
    it(`${name}: fate が main / variant ⇔ 解決できる`, () => {
      const ctx = ctxOf(rows);
      for (const ref of REFS) {
        const connected = isConnectedFate(articleRefFate(ref, rows));
        expect(connected, `${ref.kind}/${ref.position}`).toBe(
          resolveCollectedRef(ref, ctx) !== null
        );
      }
    });
  }
});
