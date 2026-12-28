import { describe, it, expect } from 'vitest';
import type {
  CollectedFileSetGroup,
  CollectedFileSetGroupDetail
} from '../../../server/helpers/inbox/collectedDtoTypes';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import { DEFAULT_MAIN_KIND_ORDER } from './collectedFileKindOrder';
import {
  buildCollectedDialogFileSets,
  deriveFilesChoice,
  resolveFilesChoice
} from './collectedFilesChoice';
import type { CollectedDialogFileSet, FilesChoiceOverrides } from './collectedTypes';

const NONE: FilesChoiceOverrides = { checked: {}, main: null, variantContentType: {} };
const VD = { images: 'cg', audio: 'voice' };

function set(
  setId: number,
  kind: CollectedFileKind,
  status: CollectedDialogFileSet['status'] = 'ready'
): CollectedDialogFileSet {
  return { collectedId: 1, setId, kind, fileCount: 3, totalBytes: 300, status };
}

function derive(
  sets: CollectedDialogFileSet[],
  over: Partial<Parameters<typeof deriveFilesChoice>[0]> = {}
) {
  return deriveFilesChoice({
    sets,
    mainHasLocalFiles: false,
    effectiveContentTypeId: '',
    kindOrder: DEFAULT_MAIN_KIND_ORDER,
    variantDefaults: VD,
    existingVariantCount: 0,
    ...over
  });
}

const resolve = (
  sets: CollectedDialogFileSet[],
  overrides: FilesChoiceOverrides = NONE,
  over: Partial<Parameters<typeof deriveFilesChoice>[0]> = {}
) => resolveFilesChoice(derive(sets, over), overrides);

describe('deriveFilesChoice の本体の既定', () => {
  const sets = [set(1, 'images'), set(2, 'audio')];

  it('workFormat に合う束が既定の本体', () => {
    const d = derive(sets, { effectiveContentTypeId: 'voice' });
    expect(d.defaultMainSetId).toBe(2);
    expect(d.mainKindMismatch).toBe(false);
  });

  it('作品形式が空なら優先順（不一致フラグは立てない）', () => {
    const d = derive(sets);
    expect(d.defaultMainSetId).toBe(1);
    expect(d.mainKindMismatch).toBe(false);
  });

  it('合う束が無ければ優先順で選び不一致フラグが立つ', () => {
    const d = derive(sets, { effectiveContentTypeId: 'novel' });
    expect(d.defaultMainSetId).toBe(1);
    expect(d.mainKindMismatch).toBe(true);
  });

  it('設定の優先順に従う', () => {
    const d = derive(sets, { kindOrder: ['audio', 'images', 'video', 'text', 'other'] });
    expect(d.defaultMainSetId).toBe(2);
  });

  it('手元のファイルがあれば本体なし・チェックは全部 OFF', () => {
    const d = derive(sets, { mainHasLocalFiles: true });
    expect(d.defaultMainSetId).toBeNull();
    expect(d.rows.every((r) => !r.defaultChecked)).toBe(true);
    const r = resolveFilesChoice(d, NONE);
    expect(r.plan).toEqual({ main: null, variants: [] });
    expect(r.checkedCount).toBe(0);
  });

  it('手元のファイルがあっても、人が本体を選べば本体になり置き換わる印が立つ', () => {
    const d = derive(sets, { mainHasLocalFiles: true });
    const none = resolveFilesChoice(d, NONE);
    expect(none.replacesLocalFiles).toBe(false);
    const r = resolveFilesChoice(d, { ...NONE, main: 2 });
    expect(r.plan.main).toBe(2);
    expect(r.replacesLocalFiles).toBe(true);
    expect(r.rows[1].checked).toBe(true);
    expect(r.checkedCount).toBe(1);
    // 受信中の束は本体にできない
    const d2 = derive([set(1, 'images', 'receiving')], { mainHasLocalFiles: true });
    expect(resolveFilesChoice(d2, { ...NONE, main: 1 }).plan.main).toBeNull();
  });

  it('受信中・取り込み済みは選べず注記が付く', () => {
    const d = derive([set(1, 'images', 'receiving'), set(2, 'audio', 'imported'), set(3, 'text')]);
    const [a, b, c] = d.rows;
    for (const row of [a, b]) {
      expect(row.defaultChecked).toBe(false);
      expect(row.canBeMain).toBe(false);
      expect(row.note).toBeTruthy();
    }
    expect(a.note).toBe('受信中は取り込めません。揃うと選べます');
    expect(b.note).toBe('取り込み済みです');
    expect(c.canBeMain).toBe(true);
    expect(d.defaultMainSetId).toBe(3);
    // 上書きでもチェックできない
    const r = resolveFilesChoice(d, { ...NONE, checked: { 1: true }, main: 1 });
    expect(r.rows[0].checked).toBe(false);
    expect(r.plan.main).toBe(3);
  });
});

describe('resolveFilesChoice', () => {
  const sets = [set(1, 'images'), set(2, 'audio'), set(3, 'text')];

  it('既定: 全部チェック・本体 1・残りは差分', () => {
    const r = resolve(sets);
    expect(r.checkedCount).toBe(3);
    expect(r.plan.main).toBe(1);
    expect(r.plan.variants.map((v) => v.setId)).toEqual([2, 3]);
  });

  it('上書きした本体のチェックを外すと次の行へ落ちる', () => {
    const r = resolve(sets, { ...NONE, main: 2, checked: { 2: false } });
    expect(r.plan.main).toBe(1);
    expect(r.plan.variants.map((v) => v.setId)).toEqual([3]);
  });

  it('上書きで本体を選べる', () => {
    expect(resolve(sets, { ...NONE, main: 3 }).plan.main).toBe(3);
  });

  it("'none' を選べる（チェックは残り全部差分）", () => {
    const r = resolve(sets, { ...NONE, main: 'none' });
    expect(r.plan.main).toBeNull();
    expect(r.plan.variants).toHaveLength(3);
  });

  it('作品形式が変わっても上書きは残る・既定の本体だけ追従する', () => {
    const o: FilesChoiceOverrides = { ...NONE, main: 3, checked: { 2: false } };
    const r = resolve(sets, o, { effectiveContentTypeId: 'manga' });
    expect(r.plan.main).toBe(3);
    expect(r.rows[1].checked).toBe(false);
    expect(resolve(sets, NONE, { effectiveContentTypeId: 'voice' }).plan.main).toBe(2);
  });

  it('チェックを全部外すと本体なし', () => {
    const r = resolve(sets, { ...NONE, checked: { 1: false, 2: false, 3: false } });
    expect(r.plan.main).toBeNull();
    expect(r.checkedCount).toBe(0);
  });

  it('作品形式が合わない束しか無い状態で上書きが変わっても不一致を再計算する', () => {
    const r = resolve(
      sets,
      { ...NONE, checked: { 1: false, 2: false } },
      {
        effectiveContentTypeId: 'manga'
      }
    );
    expect(r.plan.main).toBe(3);
    expect(r.mainKindMismatch).toBe(true);
  });
});

describe('差分の作品形式', () => {
  const sets = [set(1, 'images'), set(2, 'images', 'ready'), set(3, 'audio'), set(4, 'video')];
  const two = [set(1, 'audio'), set(2, 'images')];

  it('本体の作品形式が kind に合えば本体に合わせる', () => {
    const r = resolve([set(1, 'images'), set(2, 'audio')], NONE, {
      effectiveContentTypeId: 'audio',
      kindOrder: ['audio', 'images', 'video', 'text', 'other']
    });
    expect(r.plan.main).toBe(2);
    const img = r.plan.variants.find((v) => v.setId === 1);
    expect(img?.contentTypeId).toBe('cg');
  });

  it('本体に合えば本体・合わなければ設定の値', () => {
    const r1 = resolve(two, NONE, {
      effectiveContentTypeId: 'manga',
      kindOrder: ['images', 'audio', 'video', 'text', 'other']
    });
    expect(r1.plan.main).toBe(2);
    expect(r1.plan.variants[0].contentTypeId).toBe('voice');
    const r2 = resolve([set(1, 'images'), set(5, 'audio')], NONE, {
      effectiveContentTypeId: 'manga',
      variantDefaults: { images: 'cg', audio: 'audio' }
    });
    expect(r2.plan.variants[0].contentTypeId).toBe('audio');
  });

  it('本体に合わない kind の差分は設定の値になる', () => {
    const r = resolve([set(1, 'audio'), set(2, 'images')], NONE, {
      effectiveContentTypeId: 'voice',
      variantDefaults: { images: 'image', audio: 'voice' }
    });
    expect(r.plan.main).toBe(1);
    expect(r.plan.variants).toEqual([{ setId: 2, kind: 'images', contentTypeId: 'image' }]);
  });

  it('上書きできる。候補外・空の値は無視して既定へ戻す', () => {
    const base = [set(1, 'audio'), set(2, 'images')];
    const o = (v: string): FilesChoiceOverrides => ({ ...NONE, variantContentType: { 2: v } });
    const opt = { kindOrder: ['audio', 'images', 'video', 'text', 'other'] as CollectedFileKind[] };
    expect(resolve(base, o('manga'), opt).plan.variants[0].contentTypeId).toBe('manga');
    expect(resolve(base, o('voice'), opt).plan.variants[0].contentTypeId).toBe('cg');
    expect(resolve(base, o(''), opt).plan.variants[0].contentTypeId).toBe('cg');
  });

  it('候補が 1 つの種類はセレクトなし・複数はあり', () => {
    const r = resolve(sets);
    const by = (id: number) => r.rows.find((x) => x.setId === id)!;
    expect(by(1).variantOptions).toEqual(['manga', 'cg', 'image']);
    expect(by(1).showVariantSelect).toBe(true);
    expect(by(3).showVariantSelect).toBe(true);
    expect(by(4).variantOptions).toEqual(['video']);
    expect(by(4).showVariantSelect).toBe(false);
  });

  it('plan の差分の contentTypeId は空でなく kind に合う', () => {
    const all = (['images', 'text', 'audio', 'video', 'other'] as const).map((k, i) =>
      set(i + 1, k)
    );
    const r = resolve(all, { ...NONE, main: 'none', variantContentType: { 1: '', 3: 'zzz' } });
    expect(r.plan.variants).toHaveLength(5);
    for (const v of r.plan.variants) {
      expect(v.contentTypeId).not.toBe('');
      expect(['cg', 'novel', 'voice', 'video', 'files']).toContain(v.contentTypeId);
    }
  });
});

describe('差分 N の番号', () => {
  it('既存の差分の数から数える（本体は番号なし）', () => {
    const r = resolve([set(1, 'images'), set(2, 'audio'), set(3, 'text')], NONE, {
      existingVariantCount: 2
    });
    expect(r.rows.map((x) => x.variantNumber)).toEqual([null, 3, 4]);
  });

  it('チェックの無い行・取り込めない行は番号なし', () => {
    const r = resolve([set(1, 'images'), set(2, 'audio', 'receiving'), set(3, 'text')], {
      ...NONE,
      checked: { 3: false }
    });
    expect(r.rows.map((x) => x.variantNumber)).toEqual([null, null, null]);
  });
});

describe('buildCollectedDialogFileSets', () => {
  const g = (
    kind: CollectedFileKind,
    complete: { imported: boolean } | null,
    pending: boolean
  ): CollectedFileSetGroup => ({
    kind,
    complete: complete && {
      setId: 10,
      kind,
      fileCount: 2,
      totalBytes: 20,
      completedAt: 'x',
      imported: complete.imported ? { contentId: 1, at: 'x' } : null
    },
    pending: pending
      ? {
          setId: 11,
          kind,
          fileCount: 5,
          totalBytes: 50,
          createdAt: 'x',
          active: false,
          stale: false
        }
      : null
  });

  it('complete 未取り込み > pending > 取り込み済み の順で 1 つへ絞る', () => {
    const sets = buildCollectedDialogFileSets(7, [
      g('images', { imported: false }, true),
      g('audio', null, true),
      g('text', { imported: true }, false),
      g('video', { imported: true }, true)
    ]);
    expect(sets.map((s) => [s.kind, s.setId, s.status, s.collectedId])).toEqual([
      ['images', 10, 'ready', 7],
      ['audio', 11, 'receiving', 7],
      ['text', 10, 'imported', 7],
      ['video', 11, 'receiving', 7]
    ]);
  });

  it('束の無い群は出さない', () => {
    expect(buildCollectedDialogFileSets(1, [g('other', null, false)])).toEqual([]);
  });

  it('詳細の群（files を持つ）から組むと、ファイル名を位置順に持つ', () => {
    const detail: CollectedFileSetGroupDetail = {
      kind: 'images',
      complete: {
        setId: 10,
        kind: 'images',
        fileCount: 2,
        totalBytes: 20,
        completedAt: 'x',
        imported: null,
        files: [
          { index: 0, name: '0001.psd', bytes: 10 },
          { index: 1, name: '0002.png', bytes: 10 }
        ],
        missing: []
      },
      pending: null
    };
    const [built] = buildCollectedDialogFileSets(7, [detail]);
    expect(built.fileNames).toEqual(['0001.psd', '0002.png']);
  });

  it('一覧の要約から組むとファイル名は不明（fileNames 無し）', () => {
    const [built] = buildCollectedDialogFileSets(7, [g('images', { imported: false }, false)]);
    expect(built.fileNames).toBeUndefined();
  });
});

describe('deriveFilesChoice: psd / clip を含む images の差分の既定', () => {
  it('psd を含む束は、本体が無くても差分の既定が image（cg にしない）', () => {
    const withPsd: CollectedDialogFileSet = {
      ...set(1, 'images'),
      fileNames: ['0001.psd', '0002.png']
    };
    expect(derive([withPsd]).rows[0].variantDefault).toBe('image');
  });

  it('psd を含まない束は従来どおり設定の既定（cg）', () => {
    const png: CollectedDialogFileSet = { ...set(1, 'images'), fileNames: ['0001.png'] };
    expect(derive([png]).rows[0].variantDefault).toBe('cg');
  });
});

describe('記事本文を本体にする', () => {
  const sets = [set(1, 'images'), set(2, 'audio')];
  const art = (checked = true, available = true) => ({ article: { available, checked } });
  const withMain = (main: FilesChoiceOverrides['main']): FilesChoiceOverrides => ({
    ...NONE,
    main
  });

  it('記事本文が無ければ従来どおり（mainIsArticle=false・状態は選べない）', () => {
    const d = derive(sets);
    expect(d.article).toMatchObject({ available: false, selectable: false, disabledReason: null });
    expect(resolveFilesChoice(d, withMain('article')).mainIsArticle).toBe(false);
  });

  it('作品形式が記事 + カードにチェック + 手元のファイル無し → 既定で記事が本体・警告なし', () => {
    const r = resolve(sets, NONE, { effectiveContentTypeId: 'article', ...art() });
    expect(r.mainIsArticle).toBe(true);
    expect(r.mainSetId).toBeNull();
    expect(r.plan.main).toBeNull();
    expect(r.mainKindMismatch).toBe(false);
    expect(r.plan.variants.map((v) => v.setId)).toEqual([1, 2]);
    expect(r.rows.every((x) => !x.isMain)).toBe(true);
  });

  it('記事本文のカードを外すと上書き article は既定（束が本体 + 不一致）へ落ちる', () => {
    const r = resolve(sets, withMain('article'), {
      effectiveContentTypeId: 'article',
      ...art(false)
    });
    expect(r.mainIsArticle).toBe(false);
    expect(r.mainSetId).toBe(1);
    expect(r.mainKindMismatch).toBe(true);
    expect(derive(sets, { ...art(false) }).article.disabledReason).toBe('unchecked');
  });

  it('作品形式が記事以外のとき、人が article を選べば本体になる（既定では選ばれない）', () => {
    const over = { effectiveContentTypeId: 'manga', ...art() };
    expect(resolve(sets, NONE, over).mainIsArticle).toBe(false);
    const r = resolve(sets, withMain('article'), over);
    expect(r.mainIsArticle).toBe(true);
    expect(r.plan.main).toBeNull();
  });

  it('本体が記事のとき、差分の既定の作品形式は作品形式を article とみなして求める', () => {
    const over = { effectiveContentTypeId: 'voice', ...art() };
    const r = resolve(sets, withMain('article'), over);
    expect(r.rows.find((x) => x.setId === 2)?.variantContentType).toBe('voice');
    const manga = resolve(sets, withMain('article'), { effectiveContentTypeId: 'manga', ...art() });
    expect(manga.rows.find((x) => x.setId === 1)?.variantContentType).toBe('cg');
    const mangaNormal = resolve(sets, NONE, { effectiveContentTypeId: 'manga', ...art() });
    expect(mangaNormal.rows.find((x) => x.setId === 2)?.variantContentType).toBe('voice');
  });

  it('メインに手元のファイルがあれば記事本文は選べない（上書きも無効）', () => {
    const over = { mainHasLocalFiles: true, effectiveContentTypeId: 'article', ...art() };
    const d = derive(sets, over);
    expect(d.article).toMatchObject({ selectable: false, disabledReason: 'localFiles' });
    expect(resolveFilesChoice(d, withMain('article')).mainIsArticle).toBe(false);
  });

  it('作品形式が記事のまま束を明示的に本体に選ぶと不一致の警告', () => {
    const r = resolve(sets, withMain(2), { effectiveContentTypeId: 'article', ...art() });
    expect(r.mainSetId).toBe(2);
    expect(r.mainIsArticle).toBe(false);
    expect(r.mainKindMismatch).toBe(true);
    const ok = resolve(sets, withMain(2), { effectiveContentTypeId: 'voice' });
    expect(ok.mainKindMismatch).toBe(false);
  });
});
