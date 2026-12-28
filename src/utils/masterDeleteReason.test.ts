import { describe, it, expect } from 'vitest';
import { masterDeleteReason } from './masterDeleteReason';

describe('masterDeleteReason', () => {
  it('件数が未指定ならゲートなし（理由なし）', () => {
    expect(masterDeleteReason(undefined)).toBeUndefined();
  });

  it('件数 0 なら削除できる（理由なし）', () => {
    expect(masterDeleteReason(0)).toBeUndefined();
  });

  it('件数が負でも理由を作らない（使用件数が正のときだけ使用中）', () => {
    expect(masterDeleteReason(-1)).toBeUndefined();
  });

  // 単位を渡さない画面は今までの行の削除ボタンと同じ文を出す
  it('単位を渡さなければ「コンテンツ」で使用中の文を返す', () => {
    expect(masterDeleteReason(34)).toBe('34件の作品で使用中のため削除できません');
  });

  it('単位を渡すとその単位で文を作る', () => {
    expect(masterDeleteReason(3, 'タグ')).toBe('3件のタグで使用中のため削除できません');
  });

  it('件数 0 なら単位を渡しても理由なし', () => {
    expect(masterDeleteReason(0, 'タグ')).toBeUndefined();
  });
});
