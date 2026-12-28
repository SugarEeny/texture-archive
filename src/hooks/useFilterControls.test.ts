import { describe, it, expect } from 'vitest';
import { isPlatformTypeDisabled } from './useFilterControls';

type T = 'purchase' | 'subscription' | 'social_media';
const all: T[] = ['purchase', 'subscription', 'social_media'];

describe('isPlatformTypeDisabled', () => {
  it('種類を選んでいなければ全て押せる', () => {
    for (const t of all) expect(isPlatformTypeDisabled([], t)).toBe(false);
  });

  it('購入を選んでいるときは全種別のプラットフォームが押せる（サブスク系サイトの買い切り）', () => {
    for (const t of all) expect(isPlatformTypeDisabled(['purchase'], t)).toBe(false);
  });

  it('購入以外を選んでいるときは同じ種別だけ押せる', () => {
    expect(isPlatformTypeDisabled(['subscription'], 'subscription')).toBe(false);
    expect(isPlatformTypeDisabled(['subscription'], 'purchase')).toBe(true);
    expect(isPlatformTypeDisabled(['subscription'], 'social_media')).toBe(true);
  });

  it('複数選択は選んだ種別のどれかに合えば押せる', () => {
    expect(isPlatformTypeDisabled(['subscription', 'social_media'], 'social_media')).toBe(false);
    expect(isPlatformTypeDisabled(['subscription', 'social_media'], 'purchase')).toBe(true);
  });
});
