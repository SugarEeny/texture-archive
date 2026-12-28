import { describe, it, expect } from 'vitest';
import { buildCopyName, duplicateViewAt, moveViewBy } from './customViewList';
import { createMockCustomView } from '../test-utils/mockCustomView';

const viewA = createMockCustomView({ id: 'a', name: 'A' });
const viewB = createMockCustomView({ id: 'b', name: 'B' });
const viewC = createMockCustomView({ id: 'c', name: 'C' });

describe('buildCopyName', () => {
  it('元の名前に「のコピー」を付ける', () => {
    expect(buildCopyName('未読の漫画')).toBe('未読の漫画 のコピー');
  });

  it('50字（サーバーの name 上限）を超えないよう元の名前を切る', () => {
    const name = buildCopyName('あ'.repeat(60));
    expect(name.length).toBeLessThanOrEqual(50);
    expect(name.endsWith(' のコピー')).toBe(true);
  });
});

describe('duplicateViewAt', () => {
  it('元の直下へ複製を挿入する（末尾ではない）', () => {
    const next = duplicateViewAt([viewA, viewB, viewC], 'a', 'new-id');

    expect(next.map((v) => v.id)).toEqual(['a', 'new-id', 'b', 'c']);
  });

  it('アイコン・条件・表示設定を引き継ぎ、id と名前だけ変える', () => {
    const source = createMockCustomView({
      id: 'a',
      name: '未読の漫画',
      icon: 'star',
      query: 'ct=manga&sort=rating:desc',
      view: { ...createMockCustomView().view, viewMode: 'tile' }
    });

    const copy = duplicateViewAt([source], 'a', 'new-id')[1];

    expect(copy).toEqual({
      id: 'new-id',
      name: '未読の漫画 のコピー',
      icon: 'star',
      query: 'ct=manga&sort=rating:desc',
      view: source.view
    });
  });

  it('存在しない id なら元の配列をそのまま返す', () => {
    const views = [viewA, viewB];
    expect(duplicateViewAt(views, 'missing', 'new-id')).toBe(views);
  });
});

describe('moveViewBy', () => {
  it('上へ移すと直前の要素と入れ替わる', () => {
    expect(moveViewBy([viewA, viewB, viewC], 'b', -1).map((v) => v.id)).toEqual(['b', 'a', 'c']);
  });

  it('下へ移すと直後の要素と入れ替わる', () => {
    expect(moveViewBy([viewA, viewB, viewC], 'b', 1).map((v) => v.id)).toEqual(['a', 'c', 'b']);
  });

  // 同一参照を返すことが「保存不要」の合図になる（呼び出し側が PUT を打たない条件）
  it('先頭を上へ / 末尾を下へ / 未知の id は元の配列をそのまま返す', () => {
    const views = [viewA, viewB];
    expect(moveViewBy(views, 'a', -1)).toBe(views);
    expect(moveViewBy(views, 'b', 1)).toBe(views);
    expect(moveViewBy(views, 'missing', 1)).toBe(views);
  });
});
