import { describe, it, expect } from 'vitest';
import { ApiError } from '../services/apiFetch';
import { deleteBlockedFrom, runDelete } from './deleteBlocked';

describe('deleteBlockedFrom', () => {
  it('アップロード中の 409 から、メッセージと作品名を取り出す', () => {
    const err = new ApiError(409, 'アップロードが終わっていない作品は削除できません', {
      error: 'アップロードが終わっていない作品は削除できません',
      uploading: [
        { id: 1, title: 'A' },
        { id: 2, title: 'B' }
      ]
    });
    expect(deleteBlockedFrom(err)).toEqual({
      message: 'アップロードが終わっていない作品は削除できません',
      titles: ['A', 'B']
    });
  });

  // 実体を貸している作品の 409 も、今は黙って何も起きないので同じ形で見せる
  it('貸し元の 409 からも作品名を取り出す', () => {
    const err = new ApiError(409, '参照されています', {
      blocked: [{ id: 3, title: 'C', borrowers: [] }]
    });
    expect(deleteBlockedFrom(err)).toEqual({ message: '参照されています', titles: ['C'] });
  });

  it('作品の一覧が無い 409 はメッセージだけ', () => {
    expect(deleteBlockedFrom(new ApiError(409, 'だめ'))).toEqual({ message: 'だめ', titles: [] });
  });

  // 409 以外（権限・サーバーの不具合・通信）は「削除できない理由」ではないので呼び出し側へ投げ直させる
  it('409 以外と ApiError 以外は null', () => {
    expect(deleteBlockedFrom(new ApiError(500, 'x'))).toBeNull();
    expect(deleteBlockedFrom(new Error('x'))).toBeNull();
  });
});

describe('runDelete', () => {
  it('成功なら null', async () => {
    expect(await runDelete(async () => {})).toBeNull();
  });

  it('409 なら理由を返す', async () => {
    const blocked = await runDelete(async () => {
      throw new ApiError(409, 'だめ');
    });
    expect(blocked).toEqual({ message: 'だめ', titles: [] });
  });

  it('409 以外は投げ直す', async () => {
    await expect(
      runDelete(async () => {
        throw new ApiError(500, 'x');
      })
    ).rejects.toThrow('x');
  });
});
