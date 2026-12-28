import { describe, it, expect } from 'vitest';
import { EMPTY_ARTICLE_FORM, type ArticleFormState } from '../articleForm';
import {
  articleDraftsReducer as reduce,
  INITIAL_ARTICLE_DRAFTS,
  type ArticleDraftsState
} from './articleDraftsReducer';
import { isDraftDirty, type ArticleDraft } from './articleDraftSummary';

const form = (over: Partial<ArticleFormState> = {}): ArticleFormState => ({
  ...EMPTY_ARTICLE_FORM,
  ...over
});
const collected = (key: string, origin: ArticleDraft['origin'], body: string): ArticleDraft => ({
  key,
  articleId: null,
  origin,
  collectedId: 9,
  form: form({ body }),
  initial: form({ body }),
  target: 'child',
  summary: { label: body },
  removed: false
});
const withExisting = (): ArticleDraftsState =>
  reduce(INITIAL_ARTICLE_DRAFTS, {
    type: 'initFromSummaries',
    items: [{ key: 'e1', articleId: 5, label: '既存' }]
  });

describe('articleDraftsReducer', () => {
  it('add: 空の手書きを足して選ぶ', () => {
    const s = reduce(INITIAL_ARTICLE_DRAFTS, { type: 'add', key: 'n1' });
    expect(s.activeKey).toBe('n1');
    expect(s.drafts[0]).toMatchObject({ articleId: null, origin: 'manual', removed: false });
    expect(isDraftDirty(s.drafts[0])).toBe(false);
  });

  it('initFromSummaries: 既存は form 未読み込みで dirty でない', () => {
    const s = withExisting();
    expect(s.drafts[0]).toMatchObject({ articleId: 5, form: null, initial: null });
    expect(isDraftDirty(s.drafts[0])).toBe(false);
  });

  it('loaded: form と initial を入れる。読み込み済みなら無視する', () => {
    let s = reduce(withExisting(), { type: 'loaded', key: 'e1', form: form({ body: 'a' }) });
    expect(s.drafts[0].form?.body).toBe('a');
    s = reduce(s, { type: 'edit', key: 'e1', patch: { body: 'b' } });
    s = reduce(s, { type: 'loaded', key: 'e1', form: form({ body: 'a' }) });
    expect(s.drafts[0].form?.body).toBe('b');
  });

  it('edit: 欄を変えると dirty・戻すと dirty でない・未読み込みは変えない', () => {
    let s = reduce(withExisting(), { type: 'edit', key: 'e1', patch: { body: 'x' } });
    expect(s.drafts[0].form).toBeNull();
    s = reduce(s, { type: 'loaded', key: 'e1', form: form({ body: 'a' }) });
    s = reduce(s, { type: 'edit', key: 'e1', patch: { body: 'b' } });
    expect(isDraftDirty(s.drafts[0])).toBe(true);
    s = reduce(s, { type: 'edit', key: 'e1', patch: { body: 'a' } });
    expect(isDraftDirty(s.drafts[0])).toBe(false);
  });

  it('remove: 既存は removed・新規は配列から除き選択も外れる。undoRemove で戻る', () => {
    let s = reduce(withExisting(), { type: 'remove', key: 'e1' });
    expect(s.drafts[0].removed).toBe(true);
    expect(isDraftDirty(s.drafts[0])).toBe(true);
    s = reduce(s, { type: 'undoRemove', key: 'e1' });
    expect(s.drafts[0].removed).toBe(false);
    s = reduce(s, { type: 'add', key: 'n1' });
    s = reduce(s, { type: 'remove', key: 'n1' });
    expect(s.drafts.map((d) => d.key)).toEqual(['e1']);
    expect(s.activeKey).toBeNull();
  });

  it('select', () => {
    const s = reduce(withExisting(), { type: 'select', key: 'e1' });
    expect(s.activeKey).toBe('e1');
  });

  describe('applyCollected（再確定）', () => {
    it('触っていない採録由来は置き換え、手書きは残す', () => {
      let s = reduce(INITIAL_ARTICLE_DRAFTS, { type: 'add', key: 'm' });
      s = reduce(s, {
        type: 'applyCollected',
        origin: 'collectedPost',
        drafts: [collected('p1', 'collectedPost', '旧')]
      });
      s = reduce(s, {
        type: 'applyCollected',
        origin: 'collectedPost',
        drafts: [collected('p2', 'collectedPost', '新')]
      });
      expect(s.drafts.map((d) => d.key)).toEqual(['m', 'p2']);
    });

    it('本体の下書きが届いたら、触っていない空の本体は入れ替え、本体は先頭に置く', () => {
      let s = reduce(INITIAL_ARTICLE_DRAFTS, { type: 'add', key: 'c' });
      s = reduce(s, { type: 'add', key: 'em', target: 'main' });
      s = reduce(s, {
        type: 'applyCollected',
        origin: 'collectedPost',
        drafts: [{ ...collected('pm', 'collectedPost', '本文'), target: 'main' }]
      });
      expect(s.drafts.map((d) => d.key)).toEqual(['pm', 'c']);
    });

    it('人が書いた本体があれば、届いた本体は足さない', () => {
      let s = reduce(INITIAL_ARTICLE_DRAFTS, { type: 'add', key: 'em', target: 'main' });
      s = reduce(s, { type: 'edit', key: 'em', patch: { body: '自分の本文' } });
      s = reduce(s, {
        type: 'applyCollected',
        origin: 'collectedPost',
        drafts: [{ ...collected('pm', 'collectedPost', '採録'), target: 'main' }]
      });
      expect(s.drafts.map((d) => d.key)).toEqual(['em']);
    });

    it('触った下書きは残す', () => {
      let s = reduce(INITIAL_ARTICLE_DRAFTS, {
        type: 'applyCollected',
        origin: 'collectedPost',
        drafts: [collected('p1', 'collectedPost', '旧')]
      });
      s = reduce(s, { type: 'edit', key: 'p1', patch: { body: '編集済み' } });
      s = reduce(s, {
        type: 'applyCollected',
        origin: 'collectedPost',
        drafts: [collected('p2', 'collectedPost', '新')]
      });
      expect(s.drafts.map((d) => d.key)).toEqual(['p1', 'p2']);
      expect(s.drafts[0].form?.body).toBe('編集済み');
    });

    it('同じ内容の再確定では、編集済みの下書きに同じ元の下書きを足さない', () => {
      let s = reduce(INITIAL_ARTICLE_DRAFTS, {
        type: 'applyCollected',
        origin: 'collectedPost',
        drafts: [collected('p1', 'collectedPost', '本文')]
      });
      s = reduce(s, { type: 'edit', key: 'p1', patch: { body: '編集済み' } });
      s = reduce(s, {
        type: 'applyCollected',
        origin: 'collectedPost',
        drafts: [collected('p2', 'collectedPost', '本文')]
      });
      // 足すと同じ記事が 2 件保存される
      expect(s.drafts.map((d) => d.key)).toEqual(['p1']);
      expect(s.drafts[0].form?.body).toBe('編集済み');
    });

    it('選択中の下書きが置き換えで消えたら選択を外す', () => {
      let s = reduce(INITIAL_ARTICLE_DRAFTS, {
        type: 'applyCollected',
        origin: 'collectedPost',
        drafts: [collected('p1', 'collectedPost', '旧')]
      });
      s = reduce(s, { type: 'select', key: 'p1' });
      s = reduce(s, { type: 'applyCollected', origin: 'collectedPost', drafts: [] });
      expect(s.activeKey).toBeNull();
    });
  });

  describe('saved', () => {
    it('成功分は articleId と initial を進め dirty でなくなる。削除済みは除く', () => {
      let s = reduce(withExisting(), { type: 'add', key: 'n1' });
      s = reduce(s, { type: 'edit', key: 'n1', patch: { body: '新' } });
      s = reduce(s, { type: 'remove', key: 'e1' });
      s = reduce(s, {
        type: 'saved',
        results: [
          { key: 'n1', outcome: 'saved', articleId: 77, form: form({ body: '新' }) },
          { key: 'e1', outcome: 'deleted' }
        ]
      });
      expect(s.drafts).toHaveLength(1);
      expect(s.drafts[0]).toMatchObject({ key: 'n1', articleId: 77 });
      expect(isDraftDirty(s.drafts[0])).toBe(false);
    });

    it('結果に無い（失敗した）下書きは残り dirty のまま', () => {
      let s = reduce(INITIAL_ARTICLE_DRAFTS, { type: 'add', key: 'n1' });
      s = reduce(s, { type: 'edit', key: 'n1', patch: { body: '新' } });
      s = reduce(s, { type: 'saved', results: [] });
      expect(isDraftDirty(s.drafts[0])).toBe(true);
    });

    it('保存中に打たれた分は dirty のまま残る', () => {
      let s = reduce(INITIAL_ARTICLE_DRAFTS, { type: 'add', key: 'n1' });
      s = reduce(s, { type: 'edit', key: 'n1', patch: { body: 'a' } });
      s = reduce(s, { type: 'edit', key: 'n1', patch: { body: 'ab' } });
      s = reduce(s, {
        type: 'saved',
        results: [{ key: 'n1', outcome: 'saved', articleId: 1, form: form({ body: 'a' }) }]
      });
      expect(isDraftDirty(s.drafts[0])).toBe(true);
    });
  });

  it('restore: 状態を丸ごと置き換える', () => {
    const next: ArticleDraftsState = { drafts: [collected('x', 'manual', 'b')], activeKey: 'x' };
    expect(reduce(withExisting(), { type: 'restore', state: next })).toBe(next);
  });

  describe('target（本体と子）', () => {
    it('add の既定は child。initFromSummaries も child', () => {
      expect(reduce(INITIAL_ARTICLE_DRAFTS, { type: 'add', key: 'n1' }).drafts[0].target).toBe(
        'child'
      );
      expect(withExisting().drafts[0].target).toBe('child');
    });

    it('initFromSummaries は target を引き継ぐ（本体の記事は articleId が作品自身）', () => {
      const s = reduce(INITIAL_ARTICLE_DRAFTS, {
        type: 'initFromSummaries',
        items: [
          { key: 'm', articleId: 1, label: '', target: 'main' },
          { key: 'c', articleId: 5, label: '子' }
        ]
      });
      expect(s.drafts.map((d) => [d.key, d.target, d.articleId])).toEqual([
        ['m', 'main', 1],
        ['c', 'child', 5]
      ]);
    });

    it('本体の下書きは追加順に関わらず先頭に置く', () => {
      let s = reduce(INITIAL_ARTICLE_DRAFTS, { type: 'add', key: 'c1' });
      s = reduce(s, { type: 'add', key: 'm', target: 'main' });
      s = reduce(s, { type: 'add', key: 'c2' });
      expect(s.drafts.map((d) => d.key)).toEqual(['m', 'c1', 'c2']);
      expect(s.drafts[0].target).toBe('main');
    });

    it('本体は 1 件まで。2 件目は足さず既存を選ぶ', () => {
      let s = reduce(INITIAL_ARTICLE_DRAFTS, { type: 'add', key: 'm1', target: 'main' });
      s = reduce(s, { type: 'add', key: 'c1' });
      s = reduce(s, { type: 'add', key: 'm2', target: 'main' });
      expect(s.drafts.filter((d) => d.target === 'main')).toHaveLength(1);
      expect(s.activeKey).toBe('m1');
    });

    it('本体は remove で配列から消えず、本文が空に戻る', () => {
      let s = reduce(INITIAL_ARTICLE_DRAFTS, { type: 'add', key: 'm', target: 'main' });
      s = reduce(s, { type: 'edit', key: 'm', patch: { body: '本文' } });
      s = reduce(s, { type: 'remove', key: 'm' });
      expect(s.drafts).toHaveLength(1);
      expect(s.drafts[0].form?.body).toBe('');
      expect(s.drafts[0].removed).toBe(false);
    });

    it('restore: target の無い古い値は child へ落とす', () => {
      const old = {
        ...collected('x', 'manual', 'b'),
        target: undefined
      } as unknown as ArticleDraft;
      const s = reduce(INITIAL_ARTICLE_DRAFTS, {
        type: 'restore',
        state: { drafts: [old], activeKey: null }
      });
      expect(s.drafts[0].target).toBe('child');
    });
  });
});
