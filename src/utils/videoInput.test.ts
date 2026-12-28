import { describe, it, expect } from 'vitest';
import { resolveVideoKeyAction, resolveTapSeek, nextVolume } from './videoInput';

describe('resolveVideoKeyAction', () => {
  it('Space / k は再生切替', () => {
    expect(resolveVideoKeyAction(' ')).toBe('toggle-play');
    expect(resolveVideoKeyAction('k')).toBe('toggle-play');
  });
  it('矢印はシーク', () => {
    expect(resolveVideoKeyAction('ArrowLeft')).toBe('seek-back');
    expect(resolveVideoKeyAction('ArrowRight')).toBe('seek-fwd');
  });
  it(', . はコマ送り', () => {
    expect(resolveVideoKeyAction(',')).toBe('frame-back');
    expect(resolveVideoKeyAction('.')).toBe('frame-fwd');
  });
  it('f=全画面 / m=ミュート / Escape=閉じる', () => {
    expect(resolveVideoKeyAction('f')).toBe('toggle-fullscreen');
    expect(resolveVideoKeyAction('m')).toBe('toggle-mute');
    expect(resolveVideoKeyAction('Escape')).toBe('close');
  });
  it('< は rate-down / > は rate-up', () => {
    expect(resolveVideoKeyAction('<')).toBe('rate-down');
    expect(resolveVideoKeyAction('>')).toBe('rate-up');
  });
  it(', / . は rate-down/up ではなくコマ送り', () => {
    expect(resolveVideoKeyAction(',')).toBe('frame-back');
    expect(resolveVideoKeyAction('.')).toBe('frame-fwd');
  });
  it('j は seek-back-long / l は seek-fwd-long', () => {
    expect(resolveVideoKeyAction('j')).toBe('seek-back-long');
    expect(resolveVideoKeyAction('l')).toBe('seek-fwd-long');
  });
  it('ArrowUp は volume-up / ArrowDown は volume-down', () => {
    expect(resolveVideoKeyAction('ArrowUp')).toBe('volume-up');
    expect(resolveVideoKeyAction('ArrowDown')).toBe('volume-down');
  });
  it('未割当キーは null', () => {
    expect(resolveVideoKeyAction('z')).toBeNull();
  });
});

describe('nextVolume', () => {
  it('dir=+1 で 5% 増加する', () => {
    expect(nextVolume(0.5, 1)).toBe(0.55);
  });
  it('dir=-1 で 5% 減少する', () => {
    expect(nextVolume(0.5, -1)).toBe(0.45);
  });
  it('上限 1.0 でクランプされる', () => {
    expect(nextVolume(1.0, 1)).toBe(1);
    expect(nextVolume(0.98, 1)).toBe(1);
  });
  it('下限 0 でクランプされる', () => {
    expect(nextVolume(0, -1)).toBe(0);
    expect(nextVolume(0.02, -1)).toBe(0);
  });
  it('float ドリフトを丸める（0.1 + 0.05 = 0.15）', () => {
    expect(nextVolume(0.1, 1)).toBe(0.15);
  });
});

describe('resolveTapSeek', () => {
  it('左1/3は -1, 右1/3は +1, 中央は 0', () => {
    expect(resolveTapSeek(10, 300)).toBe(-1);
    expect(resolveTapSeek(290, 300)).toBe(1);
    expect(resolveTapSeek(150, 300)).toBe(0);
  });
  it('幅が 0 なら 0', () => {
    expect(resolveTapSeek(10, 0)).toBe(0);
  });
});
