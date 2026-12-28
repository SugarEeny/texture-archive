// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { validateFileSource, type WorkForPlan } from './fileSourcePlan';

const work = (over: Partial<WorkForPlan> = {}): WorkForPlan => ({
  id: 1,
  path: 'contents/other/1',
  fileSourceContentId: null,
  parentContentId: null,
  hasBorrowers: false,
  ...over,
});

describe('validateFileSource', () => {
  it('実体を持つ 2 作品なら通す', () => {
    const r = validateFileSource(work({ id: 1 }), work({ id: 2 }));
    expect(r.ok).toBe(true);
  });

  it('作品が見つからなければ拒む', () => {
    expect(validateFileSource(null, work({ id: 2 }))).toMatchObject({ ok: false, reason: 'not-found' });
    expect(validateFileSource(work({ id: 1 }), null)).toMatchObject({ ok: false, reason: 'not-found' });
  });

  it('同じ作品どうしは拒む', () => {
    expect(validateFileSource(work({ id: 1 }), work({ id: 1 }))).toMatchObject({
      ok: false,
      reason: 'same-content',
    });
  });

  it('finalize 前の作品は拒む（実体がまだ置かれていない）', () => {
    expect(validateFileSource(work({ id: 1, path: null }), work({ id: 2 }))).toMatchObject({
      ok: false,
      reason: 'borrower-not-finalized',
    });
    expect(validateFileSource(work({ id: 1 }), work({ id: 2, path: null }))).toMatchObject({
      ok: false,
      reason: 'lender-not-finalized',
    });
  });

  it('貸し元が自分も借り手なら拒む（貸し借りの連鎖を作らない）', () => {
    // A→B→C を許すと、C を消すときに辿る先が増えて壊れ方が読めなくなる
    const r = validateFileSource(work({ id: 1 }), work({ id: 2, fileSourceContentId: 3 }));
    expect(r).toMatchObject({ ok: false, reason: 'lender-is-borrower' });
  });

  it('借り手が既に誰かに貸しているなら拒む（その相手の実体が消える）', () => {
    const r = validateFileSource(work({ id: 1, hasBorrowers: true }), work({ id: 2 }));
    expect(r).toMatchObject({ ok: false, reason: 'borrower-is-lender' });
  });

  it('バリアントの子は拒む（既に親子関係が宣言されている）', () => {
    expect(validateFileSource(work({ id: 1, parentContentId: 9 }), work({ id: 2 }))).toMatchObject({
      ok: false,
      reason: 'variant-child',
    });
    expect(validateFileSource(work({ id: 1 }), work({ id: 2, parentContentId: 9 }))).toMatchObject({
      ok: false,
      reason: 'variant-child',
    });
  });

  it('既に同じ相手から借りているなら何もしない扱いにする', () => {
    const r = validateFileSource(work({ id: 1, fileSourceContentId: 2 }), work({ id: 2 }));
    expect(r).toMatchObject({ ok: false, reason: 'already-linked' });
  });

  it('拒む理由は人が読める文言を伴う（画面にそのまま出す）', () => {
    const r = validateFileSource(work({ id: 1 }), work({ id: 1 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message.length).toBeGreaterThan(0);
  });
});
