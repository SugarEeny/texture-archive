import { describe, it, expect } from 'vitest';
import {
  formatPurchaseOwner,
  isPurchaseOwnerModified,
  ownerSwitchNote,
  purchaseOwnerError,
  purchaseOwnerPayload,
  purchaseOwnerRestoreTarget,
  type PurchaseOwnerValue
} from './purchaseOwner';

const value = (over: Partial<PurchaseOwnerValue> = {}): PurchaseOwnerValue => ({
  kind: 'publisher',
  publisher: { name: '', id: null },
  author: { name: '', id: null },
  ...over
});

describe('purchaseOwnerPayload', () => {
  it('サークルを選んでいればサークルだけを送る（作者側に値が残っていても送らない）', () => {
    const v = value({
      kind: 'publisher',
      publisher: { name: ' ねこみみ工房 ', id: 3 },
      author: { name: 'Mika Aoyama', id: 7 }
    });
    expect(purchaseOwnerPayload(v)).toEqual({ publisher: { id: 3, name: 'ねこみみ工房' } });
  });

  it('作者を選んでいれば作者だけを送る', () => {
    const v = value({
      kind: 'author',
      publisher: { name: 'ねこみみ工房', id: 3 },
      author: { name: 'しろくま', id: null }
    });
    expect(purchaseOwnerPayload(v)).toEqual({ author: { id: null, name: 'しろくま' } });
  });
});

describe('purchaseOwnerError', () => {
  it('選んでいる種類の名前が空ならエラー（もう片方が埋まっていても送られないので通さない）', () => {
    const v = value({ kind: 'author', publisher: { name: 'ねこみみ工房', id: 3 } });
    expect(purchaseOwnerError(v)).toBe('パブリッシャーか作者のどちらかを入れてください');
  });

  it('空白だけの名前もエラー', () => {
    expect(purchaseOwnerError(value({ publisher: { name: '  ', id: null } }))).toBe(
      'パブリッシャーか作者のどちらかを入れてください'
    );
  });

  it('選んでいる種類に名前があれば null', () => {
    expect(
      purchaseOwnerError(value({ kind: 'author', author: { name: 'しろくま', id: null } }))
    ).toBe(null);
  });
});

describe('purchaseOwnerRestoreTarget', () => {
  it('今の種類が空で、もう片方が埋まっていれば、もう片方へ戻す対象を返す', () => {
    const v = value({ kind: 'author', publisher: { name: 'ねこみみ工房', id: 3 } });
    expect(purchaseOwnerRestoreTarget(v)).toEqual({ kind: 'publisher', name: 'ねこみみ工房' });
  });

  it('今の種類に値があれば戻す対象は無い', () => {
    const v = value({
      kind: 'author',
      publisher: { name: 'ねこみみ工房', id: 3 },
      author: { name: 'しろくま', id: null }
    });
    expect(purchaseOwnerRestoreTarget(v)).toBe(null);
  });

  it('両方空なら戻す対象は無い', () => {
    expect(purchaseOwnerRestoreTarget(value({ kind: 'author' }))).toBe(null);
  });
});

describe('isPurchaseOwnerModified', () => {
  const initial = { kind: 'publisher' as const, name: 'ねこみみ工房', id: 3 };

  it('種類と今の種類の値が初期値と同じなら変更なし（もう片方に値が残っていても数えない）', () => {
    const v = value({
      publisher: { name: 'ねこみみ工房', id: 3 },
      author: { name: 'しろくま', id: null }
    });
    expect(isPurchaseOwnerModified(v, initial)).toBe(false);
  });

  it('種類だけ違えば変更あり', () => {
    const v = value({ kind: 'author', publisher: { name: 'ねこみみ工房', id: 3 } });
    expect(isPurchaseOwnerModified(v, initial)).toBe(true);
  });

  it('名前だけ違えば変更あり', () => {
    expect(
      isPurchaseOwnerModified(value({ publisher: { name: '青い鳥文庫', id: 3 } }), initial)
    ).toBe(true);
  });

  it('id だけ違えば変更あり（同名別人への差し替え）', () => {
    expect(
      isPurchaseOwnerModified(value({ publisher: { name: 'ねこみみ工房', id: 4 } }), initial)
    ).toBe(true);
  });
});

describe('formatPurchaseOwner / ownerSwitchNote', () => {
  it('種類つきの表記にする（確認モーダルの差分や「元:」の表示用）', () => {
    expect(formatPurchaseOwner('publisher', 'ねこみみ工房')).toBe('パブリッシャー「ねこみみ工房」');
    expect(formatPurchaseOwner('author', 'Mika Aoyama')).toBe('作者「Mika Aoyama」');
  });

  it('側が入れ替わるときの注記', () => {
    expect(ownerSwitchNote('publisher', 'author')).toBe('パブリッシャーを外して作者にします');
    expect(ownerSwitchNote('author', 'publisher')).toBe('作者を外してパブリッシャーにします');
  });
});
