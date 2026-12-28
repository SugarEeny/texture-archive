import { describe, it, expect } from 'vitest';
import { resolveContentDirection, decideDirectionOnOpen } from './directionOnOpen';

describe('resolveContentDirection', () => {
  it('DB の値があればそれを返す（cbz は無視）', () => {
    expect(resolveContentDirection('ltr', 'rtl')).toBe('ltr');
    expect(resolveContentDirection('rtl', null)).toBe('rtl');
  });

  it('DB が null / undefined なら cbz の値を返す', () => {
    expect(resolveContentDirection(null, 'rtl')).toBe('rtl');
    expect(resolveContentDirection(undefined, 'rtl')).toBe('rtl');
  });

  it('DB も cbz も無ければ null', () => {
    expect(resolveContentDirection(null, null)).toBeNull();
    expect(resolveContentDirection(undefined, null)).toBeNull();
  });
});

describe('decideDirectionOnOpen', () => {
  it('policy=content かつ contentDirection ありなら作品の方向を採用し、提案は出さない', () => {
    expect(
      decideDirectionOnOpen({ policy: 'content', userDirection: 'ltr', contentDirection: 'rtl' })
    ).toEqual({ direction: 'rtl', suggestion: null });
  });

  it('policy=content でも contentDirection が無ければ userDirection を使う', () => {
    expect(
      decideDirectionOnOpen({ policy: 'content', userDirection: 'ltr', contentDirection: null })
    ).toEqual({ direction: 'ltr', suggestion: null });
  });

  it('policy=user は userDirection を採用し、contentDirection が異なれば提案する', () => {
    expect(
      decideDirectionOnOpen({ policy: 'user', userDirection: 'ltr', contentDirection: 'rtl' })
    ).toEqual({ direction: 'ltr', suggestion: 'rtl' });
  });

  it('policy=user で contentDirection が userDirection と同じなら提案しない', () => {
    expect(
      decideDirectionOnOpen({ policy: 'user', userDirection: 'rtl', contentDirection: 'rtl' })
    ).toEqual({ direction: 'rtl', suggestion: null });
  });

  it('policy=user で contentDirection が無ければ提案しない', () => {
    expect(
      decideDirectionOnOpen({ policy: 'user', userDirection: 'ltr', contentDirection: null })
    ).toEqual({ direction: 'ltr', suggestion: null });
  });

  it('userDirection が ttb でも contentDirection と異なれば提案する', () => {
    expect(
      decideDirectionOnOpen({ policy: 'user', userDirection: 'ttb', contentDirection: 'rtl' })
    ).toEqual({ direction: 'ttb', suggestion: 'rtl' });
  });
});
