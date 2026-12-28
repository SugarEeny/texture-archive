import { describe, expect, it } from 'vitest';
import { parseOpenId, resolveInboxDetailView } from './inboxDetailView';

describe('parseOpenId', () => {
  it('正の整数の文字列だけ数値にする', () => {
    expect(parseOpenId('12')).toBe(12);
    expect(parseOpenId('1')).toBe(1);
  });

  it.each([[null], ['abc'], ['0'], ['-1'], ['1.5'], ['']])('%p は null', (raw) => {
    expect(parseOpenId(raw)).toBeNull();
  });
});

describe('resolveInboxDetailView', () => {
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }];

  // 表1行目: SP・openId が items にある → 詳細を開く
  it('SP・openId が items にあれば detailOpen かつ selectedId=openId、staleOpenId=false', () => {
    expect(
      resolveInboxDetailView({ items, selectedId: 1, openId: 2, narrow: true, listReady: true })
    ).toEqual({ selectedId: 2, detailOpen: true, staleOpenId: false });
  });

  // 表2行目: SP・openId が items に無い・listReady → 閉じて stale
  it('SP・openId が items に無く listReady なら閉じて staleOpenId=true', () => {
    const result = resolveInboxDetailView({
      items,
      selectedId: 1,
      openId: 99,
      narrow: true,
      listReady: true
    });
    expect(result.detailOpen).toBe(false);
    expect(result.staleOpenId).toBe(true);
    // 選択規則: selectedId(1) が items にあるので据え置き
    expect(result.selectedId).toBe(1);
  });

  // 表3行目: SP・openId が items に無い・読み込み中 → 閉じるが stale ではない
  it('SP・openId が items に無く読み込み中なら staleOpenId=false', () => {
    const result = resolveInboxDetailView({
      items,
      selectedId: 1,
      openId: 99,
      narrow: true,
      listReady: false
    });
    expect(result.detailOpen).toBe(false);
    expect(result.staleOpenId).toBe(false);
    expect(result.selectedId).toBe(1);
  });

  // 表4行目: PC・openId がある → 常に閉じて stale（?id は常に剥がす）
  it('PC・openId があれば detailOpen=false・staleOpenId=true', () => {
    const result = resolveInboxDetailView({
      items,
      selectedId: 1,
      openId: 99,
      narrow: false,
      listReady: true
    });
    expect(result.detailOpen).toBe(false);
    expect(result.staleOpenId).toBe(true);
  });

  // 一覧の読み込み前に剥がすと、読み込み後に ?id の行を選べず先頭が選ばれる（直リンク・リロード）
  it('PC・openId が items に無く読み込み中なら staleOpenId=false で選択も据え置く', () => {
    const result = resolveInboxDetailView({
      items: [],
      selectedId: null,
      openId: 2,
      narrow: false,
      listReady: false
    });
    expect(result).toEqual({ selectedId: null, detailOpen: false, staleOpenId: false });
  });

  // 表4行目の括弧書き: PC で openId が items にあれば selectedId=openId にする（?id=2 で入ると選択が2）
  it('PC・openId が items にあれば選択も openId に揃える', () => {
    const result = resolveInboxDetailView({
      items,
      selectedId: 1,
      openId: 2,
      narrow: false,
      listReady: true
    });
    expect(result.selectedId).toBe(2);
    expect(result.detailOpen).toBe(false);
    expect(result.staleOpenId).toBe(true);
  });

  describe('詳細を開いていないときの選択規則', () => {
    it('items が空なら selectedId は据え置き（null のまま）', () => {
      const result = resolveInboxDetailView({
        items: [],
        selectedId: null,
        openId: null,
        narrow: false,
        listReady: true
      });
      expect(result.selectedId).toBeNull();
    });

    it('items が空なら selectedId は据え置き（値があればその値のまま）', () => {
      const result = resolveInboxDetailView({
        items: [],
        selectedId: 5,
        openId: null,
        narrow: false,
        listReady: true
      });
      expect(result.selectedId).toBe(5);
    });

    it('selectedId が items にあれば据え置き', () => {
      const result = resolveInboxDetailView({
        items,
        selectedId: 3,
        openId: null,
        narrow: false,
        listReady: true
      });
      expect(result.selectedId).toBe(3);
    });

    it('それ以外は PC なら先頭 items[0].id', () => {
      const result = resolveInboxDetailView({
        items,
        selectedId: 99,
        openId: null,
        narrow: false,
        listReady: true
      });
      expect(result.selectedId).toBe(1);
    });

    it('それ以外は SP なら null（SP は自動選択しない）', () => {
      const result = resolveInboxDetailView({
        items,
        selectedId: 99,
        openId: null,
        narrow: true,
        listReady: true
      });
      expect(result.selectedId).toBeNull();
    });

    it('SP・openId が無ければ selectedId が items にあっても null にはせず据え置き', () => {
      const result = resolveInboxDetailView({
        items,
        selectedId: 2,
        openId: null,
        narrow: true,
        listReady: true
      });
      expect(result.selectedId).toBe(2);
    });
  });

  it('PC で openId が無ければ detailOpen=false・staleOpenId=false（既存 InboxPage の挙動）', () => {
    const result = resolveInboxDetailView({
      items,
      selectedId: null,
      openId: null,
      narrow: false,
      listReady: true
    });
    expect(result).toEqual({ selectedId: 1, detailOpen: false, staleOpenId: false });
  });

  describe('文字列のキー（/inbox/creators の支払先 `?payee=`）', () => {
    const payees = [{ id: '3:pay-1' }, { id: '3:pay-2' }];

    it('SP・openId が items にあれば同じ文字列のキーで開く', () => {
      const result = resolveInboxDetailView<string>({
        items: payees,
        selectedId: null,
        openId: '3:pay-2',
        narrow: true,
        listReady: true
      });
      expect(result).toEqual({ selectedId: '3:pay-2', detailOpen: true, staleOpenId: false });
    });

    it('PC・openId が無ければ先頭の文字列のキーを選ぶ', () => {
      const result = resolveInboxDetailView<string>({
        items: payees,
        selectedId: null,
        openId: null,
        narrow: false,
        listReady: true
      });
      expect(result).toEqual({ selectedId: '3:pay-1', detailOpen: false, staleOpenId: false });
    });
  });
});
