import { describe, it, expect, beforeEach } from 'vitest';
import {
  loadPersistedAudioQueue,
  savePersistedAudioQueue,
  loadPersistedRepeatMode,
  savePersistedRepeatMode,
  STORAGE_KEY,
  REPEAT_STORAGE_KEY
} from './audioQueuePersistence';
import type { AudioQueueItem } from '../utils/audioQueue';

const track: AudioQueueItem = {
  contentId: 1,
  fileIndex: 0,
  kind: 'audio',
  fileName: '01.mp3',
  durationMs: 60000,
  contentTitle: 'アルバムA',
  thumbnailUrl: '/thumb/1.jpg',
  version: 'v1'
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

describe('audioQueuePersistence', () => {
  it('保存したキューと currentIndex を読み戻せる', () => {
    savePersistedAudioQueue([track], 0);
    expect(loadPersistedAudioQueue()).toEqual({ queue: [track], currentIndex: 0 });
  });

  it('未保存なら空キュー + currentIndex=-1', () => {
    expect(loadPersistedAudioQueue()).toEqual({ queue: [], currentIndex: -1 });
  });

  it('壊れた JSON は空キューにフォールバック', () => {
    sessionStorage.setItem(STORAGE_KEY, '{broken');
    expect(loadPersistedAudioQueue()).toEqual({ queue: [], currentIndex: -1 });
  });

  it('currentIndex がキュー範囲外なら先頭に丸める', () => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ queue: [track], currentIndex: 9 }));
    expect(loadPersistedAudioQueue().currentIndex).toBe(0);
  });

  it('空キューを保存するとエントリを削除する', () => {
    savePersistedAudioQueue([track], 0);
    savePersistedAudioQueue([], -1);
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  /**
   * 統合キュー化で保存先を ta:playQueue へ移した。**旧 ta:audioQueue は読まない** —
   * 旧形式の項目は kind を持たず、装置の振り分けが全て音声側へ落ちて動画作品が
   * 音声エンドポイントを叩くため。後方互換の読み込みを誰かが戻したらここが落ちる。
   */
  it('旧キー ta:audioQueue に値があっても復元しない', () => {
    sessionStorage.setItem(
      'ta:audioQueue',
      JSON.stringify({ queue: [{ ...track, kind: undefined }], currentIndex: 0 })
    );
    expect(loadPersistedAudioQueue()).toEqual({ queue: [], currentIndex: -1 });
  });

  it('保存先は ta:playQueue（旧キーへは書かない）', () => {
    savePersistedAudioQueue([track], 0);
    expect(sessionStorage.getItem('ta:playQueue')).not.toBeNull();
    expect(sessionStorage.getItem('ta:audioQueue')).toBeNull();
  });

  /**
   * 手で書き換えられた sessionStorage や旧形式の残骸が流れ込む経路は型では塞げない。
   * kind の無い行を残すと装置の振り分けが全て音声側へ落ち、動画作品が音声エンドポイントを叩く。
   */
  it('kind が無い項目は捨てて復元する', () => {
    const broken = { ...track } as Record<string, unknown>;
    delete broken.kind;
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ queue: [broken, { ...track, fileIndex: 1 }], currentIndex: 1 })
    );
    const restored = loadPersistedAudioQueue();
    expect(restored.queue).toHaveLength(1);
    expect(restored.queue[0].fileIndex).toBe(1);
  });

  it('kind が未知の値の項目も捨てる', () => {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ queue: [{ ...track, kind: 'image' }], currentIndex: 0 })
    );
    expect(loadPersistedAudioQueue()).toEqual({ queue: [], currentIndex: -1 });
  });

  // 落とした後の長さで丸めないと、範囲外を指したまま復元されて再生が始まらない
  it('項目を捨てた結果 currentIndex が範囲外になったら先頭へ丸める', () => {
    const broken = { ...track, fileIndex: 5 } as Record<string, unknown>;
    delete broken.kind;
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ queue: [track, broken], currentIndex: 1 })
    );
    expect(loadPersistedAudioQueue().currentIndex).toBe(0);
  });

  describe('repeatMode', () => {
    it('保存したリピートモードを読み戻せる', () => {
      savePersistedRepeatMode('all');
      expect(loadPersistedRepeatMode()).toBe('all');
    });

    it('未保存・不正値は none にフォールバック', () => {
      expect(loadPersistedRepeatMode()).toBe('none');
      localStorage.setItem(REPEAT_STORAGE_KEY, 'loop');
      expect(loadPersistedRepeatMode()).toBe('none');
    });

    it('localStorage に保存する（ブラウザを閉じても既定リピートモードとして引き継ぐ）', () => {
      savePersistedRepeatMode('one');
      expect(localStorage.getItem(REPEAT_STORAGE_KEY)).toBe('one');
      expect(sessionStorage.getItem(REPEAT_STORAGE_KEY)).toBeNull();
    });

    it('キー名は ta:audio:repeatMode（他の audio キーと同じ命名規則）', () => {
      expect(REPEAT_STORAGE_KEY).toBe('ta:audio:repeatMode');
    });
  });
});
