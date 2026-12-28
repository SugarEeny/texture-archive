import { describe, it, expect } from 'vitest';
import {
  resolvePlayQueueTarget,
  canProbeAudioAvailability,
  resolveQueueFollowUrl,
  buildQueueVideoSession
} from './playQueueDispatch';
import { createMockAudioQueueItem } from '../test-utils/mockAudioQueue';

/**
 * 装置の振り分けは1箇所に閉じ込めてある。ここが崩れると、動画項目が音声エンドポイントを
 * 叩いて 404 になり、実在する作品のトラックがキューから丸ごと消える（型は通るので
 * typecheck では検出できない）。
 */
describe('resolvePlayQueueTarget', () => {
  it('項目が無ければ none（src を外す合図）', () => {
    expect(resolvePlayQueueTarget(null)).toEqual({ device: 'none' });
  });

  it('音声項目は <audio> 用の src を返す', () => {
    const item = createMockAudioQueueItem(7, 2, { kind: 'audio', version: 'v1' });
    const target = resolvePlayQueueTarget(item);
    expect(target.device).toBe('audio');
    expect(target).toHaveProperty('src');
    if (target.device === 'audio') {
      expect(target.src).toContain('/contents/7/audio/file');
      expect(target.src).toContain('v=v1');
    }
  });

  /**
   * **src を返さない**ことが本質。返してしまうと <audio> が動画作品の
   * 音声エンドポイントを叩く。
   */
  it('動画項目は video を返し src を持たない', () => {
    const item = createMockAudioQueueItem(9, 0, { kind: 'video' });
    const target = resolvePlayQueueTarget(item);
    expect(target).toEqual({ device: 'video' });
    expect(target).not.toHaveProperty('src');
  });

  /**
   * 欠番は src を貼ると 404 になり、isAudioTrackGone → dropContents で
   * その作品の他のトラックまでキューから消える。
   */
  it('欠番はどの装置にも触らない（kind を問わず skip）', () => {
    const audio = createMockAudioQueueItem(1, 0, { kind: 'audio', missing: true });
    const video = createMockAudioQueueItem(2, 0, { kind: 'video', missing: true });
    expect(resolvePlayQueueTarget(audio)).toEqual({ device: 'skip' });
    expect(resolvePlayQueueTarget(video)).toEqual({ device: 'skip' });
  });
});

describe('canProbeAudioAvailability', () => {
  it('音声項目は 404 確認してよい', () => {
    expect(canProbeAudioAvailability(createMockAudioQueueItem(1, 0, { kind: 'audio' }))).toBe(true);
  });

  it('欠番は 404 確認してはいけない（実在しないので必ず 404 になる）', () => {
    expect(
      canProbeAudioAvailability(createMockAudioQueueItem(1, 0, { kind: 'audio', missing: true }))
    ).toBe(false);
  });

  // 動画作品には音声ファイルが無いので必ず 404 になり、dropContents が作品ごと消してしまう
  it('動画項目は 404 確認してはいけない', () => {
    expect(canProbeAudioAvailability(createMockAudioQueueItem(1, 0, { kind: 'video' }))).toBe(
      false
    );
  });
});

/**
 * 追従は「再生中アイテムのビューアーに滞在している時だけ」。一覧を見ている最中に
 * 画面が飛ぶのは、利用者が自分で選んだ現在地を奪うことになる。
 */
describe('resolveQueueFollowUrl', () => {
  const prev = (id: number, f = 0) => createMockAudioQueueItem(id, f, { kind: 'audio' });
  const next = createMockAudioQueueItem(20, 3, { kind: 'audio' });

  it('直前の作品のビューアーに居るなら次の作品のビューアーへ', () => {
    expect(resolveQueueFollowUrl(next, '/contents/10/view', prev(10))).toBe(
      '/contents/20/view?file=3&restart=1'
    );
  });

  // 動画だけの機能にしない（混在キューで音声だけ据え置くと前の作品の画面で別の作品が鳴る）
  it('作品跨ぎは kind を問わず同じ判定になる', () => {
    const video = createMockAudioQueueItem(20, 3, { kind: 'video' });
    expect(resolveQueueFollowUrl(video, '/contents/10/view', prev(10))).toBe(
      resolveQueueFollowUrl(next, '/contents/10/view', prev(10))
    );
  });

  it('ビューアー以外を見ているなら追わせない', () => {
    expect(resolveQueueFollowUrl(next, '/contents', prev(10))).toBeNull();
    expect(resolveQueueFollowUrl(next, '/playlists/1', prev(10))).toBeNull();
  });

  it('別作品のビューアーを開いているなら追わせない', () => {
    expect(resolveQueueFollowUrl(next, '/contents/99/view', prev(10))).toBeNull();
  });

  /**
   * 動画ビューアーのセッションは URL（?file=）から開かれる。URL が動かないとキューだけ
   * 次のファイルへ進んで**何も鳴らないまま止まる**（実機で踏んだ）。
   */
  it('同一作品内のファイル送りは動画なら追わせる', () => {
    const v1 = createMockAudioQueueItem(10, 1, { kind: 'video' });
    expect(resolveQueueFollowUrl(v1, '/contents/10/view', prev(10, 0))).toBe(
      '/contents/10/view?file=1&restart=1'
    );
  });

  // 音声ビューアーはキューが直接 <audio> を駆動する。動かすと曲送りのたびに履歴が書き換わる
  it('同一作品内のファイル送りでも音声なら追わせない', () => {
    const a1 = createMockAudioQueueItem(10, 1, { kind: 'audio' });
    expect(resolveQueueFollowUrl(a1, '/contents/10/view', prev(10, 0))).toBeNull();
  });

  it('同じファイルへの再入では追わせない', () => {
    const same = createMockAudioQueueItem(10, 0, { kind: 'video' });
    expect(resolveQueueFollowUrl(same, '/contents/10/view', prev(10, 0))).toBeNull();
  });

  it('直前が無い（新規再生）なら現在地を動かさない', () => {
    expect(resolveQueueFollowUrl(next, '/contents/10/view', null)).toBeNull();
  });

  it('欠番へは遷移しない', () => {
    const missing = createMockAudioQueueItem(20, 3, { kind: 'video', missing: true });
    expect(resolveQueueFollowUrl(missing, '/contents/10/view', prev(10))).toBeNull();
  });
});

describe('buildQueueVideoSession', () => {
  /**
   * 進捗100%の作品へ前進すると末尾シーク→即 ended→次へ、を連鎖する。
   * キュー前進は常に先頭から（D11）。
   */
  it('必ず頭出しで開き、キュー駆動の印を付ける', () => {
    const s = buildQueueVideoSession(createMockAudioQueueItem(5, 2, { kind: 'video' }));
    expect(s.skipResume).toBe(true);
    expect(s.queueDriven).toBe(true);
    expect(s.contentId).toBe(5);
    expect(s.fileIndex).toBe(2);
  });
});
