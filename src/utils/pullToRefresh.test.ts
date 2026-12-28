import { describe, it, expect } from 'vitest';
import {
  PULL_REFRESH_THRESHOLD_PX,
  PULL_REFRESH_RESISTANCE,
  pullOffset,
  resolvePullPhase,
  canStartPull
} from './pullToRefresh';

describe('pullOffset', () => {
  it('0 以下は 0', () => {
    expect(pullOffset(0)).toBe(0);
    expect(pullOffset(-30)).toBe(0);
  });
  it('抵抗をかける', () => {
    expect(pullOffset(100)).toBe(100 * PULL_REFRESH_RESISTANCE);
  });
  it('上限 120 で頭打ち', () => {
    expect(pullOffset(10000)).toBe(120);
  });
});

describe('resolvePullPhase', () => {
  it('0 は idle / しきい値未満は pulling / 以上は armed', () => {
    expect(resolvePullPhase(0)).toBe('idle');
    expect(resolvePullPhase(PULL_REFRESH_THRESHOLD_PX - 1)).toBe('pulling');
    expect(resolvePullPhase(PULL_REFRESH_THRESHOLD_PX)).toBe('armed');
  });
});

describe('canStartPull', () => {
  const setup = () => {
    const root = document.createElement('div');
    const mid = document.createElement('div');
    const leaf = document.createElement('span');
    mid.appendChild(leaf);
    root.appendChild(mid);
    document.body.appendChild(root);
    return { root, mid, leaf };
  };
  it('先頭なら true', () => {
    const { root, leaf } = setup();
    expect(canStartPull(leaf, root)).toBe(true);
  });
  it('root が scrollTop > 0 なら false', () => {
    const { root, leaf } = setup();
    root.scrollTop = 10;
    expect(canStartPull(leaf, root)).toBe(false);
  });
  it('祖先が scrollTop > 0 なら false', () => {
    const { root, mid, leaf } = setup();
    mid.scrollTop = 5;
    expect(canStartPull(leaf, root)).toBe(false);
  });
  it('入力部品 / slider / data-no-pull-refresh の中は false', () => {
    const cases = [
      '<input />',
      '<textarea></textarea>',
      '<select></select>',
      '<div contenteditable="true"></div>',
      '<div role="slider"></div>',
      '<div data-no-pull-refresh></div>'
    ];
    for (const html of cases) {
      const { root, mid } = setup();
      mid.innerHTML = html;
      expect(canStartPull(mid.firstElementChild, root)).toBe(false);
    }
  });
  it('target が Element でなければ true', () => {
    const { root } = setup();
    expect(canStartPull(null, root)).toBe(true);
  });
});
