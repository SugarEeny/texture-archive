// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { applyMarqueeSetting, useMarqueeSetting } from './useMarqueeSetting';

const LS_KEY = 'ta:display:marquee';
const html = () => document.documentElement;

beforeEach(() => {
  localStorage.clear();
  html().classList.remove('no-marquee');
});

describe('applyMarqueeSetting', () => {
  it('保存が無ければ既定 ON で、<html> に no-marquee を付けない', () => {
    applyMarqueeSetting();
    expect(html().classList.contains('no-marquee')).toBe(false);
  });

  it("'false' が保存されていれば no-marquee を付ける", () => {
    localStorage.setItem(LS_KEY, 'false');
    applyMarqueeSetting();
    expect(html().classList.contains('no-marquee')).toBe(true);
  });

  it('不正な値は既定 ON として扱う', () => {
    localStorage.setItem(LS_KEY, 'xxx');
    applyMarqueeSetting();
    expect(html().classList.contains('no-marquee')).toBe(false);
  });
});

describe('useMarqueeSetting', () => {
  it('既定は true', () => {
    const { result } = renderHook(() => useMarqueeSetting());
    expect(result.current.marquee).toBe(true);
  });

  it('OFF にすると保存し、<html> に no-marquee が付く。ON に戻すと外れる', () => {
    const { result } = renderHook(() => useMarqueeSetting());
    act(() => result.current.setMarquee(false));
    expect(result.current.marquee).toBe(false);
    expect(localStorage.getItem(LS_KEY)).toBe('false');
    expect(html().classList.contains('no-marquee')).toBe(true);
    act(() => result.current.setMarquee(true));
    expect(localStorage.getItem(LS_KEY)).toBe('true');
    expect(html().classList.contains('no-marquee')).toBe(false);
  });
});
