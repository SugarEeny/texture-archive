import { describe, it, expect, beforeEach } from 'vitest';
import {
  loadAudioVolume,
  saveAudioVolume,
  AUDIO_PERSISTENCE,
  readScope,
  writeScope,
  SCOPE_KEY
} from './audioVolumeStore';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('audioVolumeStore', () => {
  it('未保存時は volume=1 / muted=false を返す', () => {
    expect(loadAudioVolume()).toEqual({ volume: 1, muted: false });
  });

  it('保存した音量を読み戻せる', () => {
    saveAudioVolume({ volume: 0.4, muted: true });
    expect(loadAudioVolume()).toEqual({ volume: 0.4, muted: true });
  });

  it('範囲外の音量は 0..1 にクランプして保存する', () => {
    saveAudioVolume({ volume: 1.5, muted: false });
    expect(loadAudioVolume().volume).toBe(1);
    saveAudioVolume({ volume: -0.2, muted: false });
    expect(loadAudioVolume().volume).toBe(0);
  });

  it('video 側のストア（ta:video:volume）とはキーが分離されている', () => {
    saveAudioVolume({ volume: 0.4, muted: false });
    expect(localStorage.getItem('ta:video:volume')).toBeNull();
    expect(localStorage.getItem('ta:audio:volume')).not.toBeNull();
  });

  it('AUDIO_PERSISTENCE は MediaControllerPersistence 形状（rate は常に 1）', () => {
    expect(AUDIO_PERSISTENCE.loadRate()).toBe(1);
    expect(AUDIO_PERSISTENCE.loadVolume()).toEqual({ volume: 1, muted: false });
    saveAudioVolume({ volume: 0.7, muted: false });
    expect(AUDIO_PERSISTENCE.loadVolume().volume).toBe(0.7);
  });

  describe('readScope / writeScope', () => {
    it('未設定なら local を返す（既存の常時保存挙動を維持）', () => {
      expect(readScope()).toBe('local');
    });

    it('保存済みの値を返す', () => {
      writeScope('session');
      expect(readScope()).toBe('session');
    });

    it('不正値なら local にフォールバック', () => {
      localStorage.setItem(SCOPE_KEY, 'invalid');
      expect(readScope()).toBe('local');
    });

    it('writeScope は localStorage に scope を保存する', () => {
      writeScope('memory');
      expect(localStorage.getItem(SCOPE_KEY)).toBe('memory');
    });
  });

  describe('スコープ別の保存先', () => {
    it('local スコープ（既定）: localStorage に save→load 往復', () => {
      saveAudioVolume({ volume: 0.3, muted: false });
      expect(localStorage.getItem('ta:audio:volume')).toBe('0.3');
      expect(loadAudioVolume()).toEqual({ volume: 0.3, muted: false });
    });

    it('session スコープ: sessionStorage に save→load 往復', () => {
      writeScope('session');
      saveAudioVolume({ volume: 0.6, muted: true });
      expect(sessionStorage.getItem('ta:audio:volume')).toBe('0.6');
      expect(localStorage.getItem('ta:audio:volume')).toBeNull();
      expect(loadAudioVolume()).toEqual({ volume: 0.6, muted: true });
    });

    it('memory スコープ: どちらの Storage にも書かず save→load 往復', () => {
      writeScope('memory');
      saveAudioVolume({ volume: 0.5, muted: false });
      expect(sessionStorage.getItem('ta:audio:volume')).toBeNull();
      expect(localStorage.getItem('ta:audio:volume')).toBeNull();
      expect(loadAudioVolume()).toEqual({ volume: 0.5, muted: false });
    });
  });
});
