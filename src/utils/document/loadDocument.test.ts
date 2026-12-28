import { describe, expect, it } from 'vitest';
import type { DocumentKind } from './documentFile';
import { loadDocument, preloadParser } from './loadDocument';

describe('loadDocument', () => {
  it('txt を青空パーサでドキュメントモデルに変換する', async () => {
    const blob = new Blob([new TextEncoder().encode('吾輩《わがはい》は猫である')]);
    const model = await loadDocument('txt', blob);
    expect(model.blocks).toHaveLength(1);
    expect(model.blocks[0].text).toBe('吾輩は猫である');
    expect(model.blocks[0].rubies).toEqual([{ start: 0, end: 2, ruby: 'わがはい' }]);
  });

  it('不正な epub（zip でない blob）はパースエラーになる', async () => {
    await expect(loadDocument('epub', new Blob(['x']))).rejects.toThrow();
  });
});

describe('preloadParser', () => {
  it('同一 kind では同一の Promise を返す（キャッシュ同一性）', async () => {
    const p1 = preloadParser('txt');
    const p2 = preloadParser('txt');
    expect(p2).toBe(p1);
    expect(typeof (await p1)).toBe('function');
  });

  it('preload 後も loadDocument が正常動作する', async () => {
    await preloadParser('txt');
    const blob = new Blob([new TextEncoder().encode('こんにちは')]);
    const model = await loadDocument('txt', blob);
    expect(model.blocks[0].text).toBe('こんにちは');
  });

  it('取得失敗時はキャッシュを破棄し再試行できる', async () => {
    // 未対応 kind の reject で「失敗した Promise をキャッシュに残さない」経路を検証する
    // （dynamic import 自体の失敗もモックなしでは再現できないが、同じ catch 経路を通る）
    const badKind = 'pdf' as DocumentKind;
    const p1 = preloadParser(badKind);
    await expect(p1).rejects.toThrow('未対応のドキュメント形式');
    const p2 = preloadParser(badKind);
    expect(p2).not.toBe(p1);
    await expect(p2).rejects.toThrow('未対応のドキュメント形式');
  });
});
