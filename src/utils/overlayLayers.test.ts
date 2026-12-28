import { describe, expect, it } from 'vitest';
import {
  canAddOverlay,
  nextStageCandidate,
  OVERLAY_MAX_LAYERS,
  overlayReducer,
  overlayRejectReasonLabel,
  type OverlayLayer,
  type OverlayState
} from './overlayLayers';

const layer = (
  id: string,
  kind: 'audio' | 'video',
  contentId = 1,
  fileIndex = 0
): OverlayLayer => ({
  id,
  kind,
  contentId,
  fileIndex,
  title: id,
  thumbnailUrl: null,
  loop: true
});
const empty: OverlayState = { layers: [], stageLayerId: null };
const main = { contentId: 100, fileIndex: 0 };

describe('canAddOverlay', () => {
  it('メインが無ければ no-main', () => {
    expect(canAddOverlay(empty, null, { kind: 'audio', contentId: 1, fileIndex: 0 })).toEqual({
      ok: false,
      reason: 'no-main'
    });
  });
  it('メインと同じ組は same-as-main・同じ作品の別ファイルは許す', () => {
    expect(canAddOverlay(empty, main, { kind: 'audio', contentId: 100, fileIndex: 0 })).toEqual({
      ok: false,
      reason: 'same-as-main'
    });
    expect(canAddOverlay(empty, main, { kind: 'audio', contentId: 100, fileIndex: 1 })).toEqual({
      ok: true
    });
  });
  it('重ね済みの組は duplicate', () => {
    const s = { layers: [layer('a', 'audio', 1, 2)], stageLayerId: null };
    expect(canAddOverlay(s, main, { kind: 'audio', contentId: 1, fileIndex: 2 })).toEqual({
      ok: false,
      reason: 'duplicate'
    });
  });
  it('全体 4 本で limit', () => {
    const layers = Array.from({ length: OVERLAY_MAX_LAYERS }, (_, i) =>
      layer(`a${i}`, 'audio', i + 1)
    );
    expect(
      canAddOverlay({ layers, stageLayerId: null }, main, {
        kind: 'audio',
        contentId: 50,
        fileIndex: 0
      })
    ).toEqual({
      ok: false,
      reason: 'limit'
    });
  });
  it('動画 2 本で video-limit・音声は足せる', () => {
    const s = { layers: [layer('v1', 'video', 1), layer('v2', 'video', 2)], stageLayerId: 'v1' };
    expect(canAddOverlay(s, main, { kind: 'video', contentId: 3, fileIndex: 0 })).toEqual({
      ok: false,
      reason: 'video-limit'
    });
    expect(canAddOverlay(s, main, { kind: 'audio', contentId: 3, fileIndex: 0 })).toEqual({
      ok: true
    });
  });
  it('判定順は limit が video-limit より先', () => {
    const layers = [
      layer('v1', 'video', 1),
      layer('v2', 'video', 2),
      layer('a1', 'audio', 3),
      layer('a2', 'audio', 4)
    ];
    expect(
      canAddOverlay({ layers, stageLayerId: 'v1' }, main, {
        kind: 'video',
        contentId: 9,
        fileIndex: 0
      })
    ).toEqual({
      ok: false,
      reason: 'limit'
    });
  });
});

describe('overlayRejectReasonLabel', () => {
  it('全ての理由に日本語の文言がある', () => {
    for (const r of ['no-main', 'same-as-main', 'duplicate', 'limit', 'video-limit'] as const) {
      expect(overlayRejectReasonLabel(r).length).toBeGreaterThan(0);
    }
    expect(overlayRejectReasonLabel('limit')).toBe('重ねられるのは 4 本までです');
  });
});

describe('overlayReducer', () => {
  it('add は末尾へ・最初の video は自動でステージ・audio はステージにならない', () => {
    let s = overlayReducer(empty, { type: 'add', layer: layer('a', 'audio') });
    expect(s.stageLayerId).toBeNull();
    s = overlayReducer(s, { type: 'add', layer: layer('v1', 'video', 2) });
    s = overlayReducer(s, { type: 'add', layer: layer('v2', 'video', 3) });
    expect(s.layers.map((l) => l.id)).toEqual(['a', 'v1', 'v2']);
    expect(s.stageLayerId).toBe('v1');
  });
  it('音だけの動画は自動でステージにならず・setStage の対象外・ステージ候補にもならない', () => {
    const audioOnly = { ...layer('v1', 'video'), audioOnly: true };
    let s = overlayReducer(empty, { type: 'add', layer: audioOnly });
    expect(s.stageLayerId).toBeNull();
    expect(overlayReducer(s, { type: 'setStage', id: 'v1' })).toBe(s);
    s = overlayReducer(s, { type: 'add', layer: layer('v2', 'video', 2) });
    expect(s.stageLayerId).toBe('v2');
    const s2 = { layers: [layer('v2', 'video', 2), audioOnly], stageLayerId: 'v2' };
    expect(overlayReducer(s2, { type: 'remove', id: 'v2' }).stageLayerId).toBeNull();
  });
  it('ステージの層を消すと残る video の先頭・無ければ null', () => {
    const s = {
      layers: [layer('v1', 'video'), layer('a', 'audio'), layer('v2', 'video')],
      stageLayerId: 'v1'
    };
    const s2 = overlayReducer(s, { type: 'remove', id: 'v1' });
    expect(s2.stageLayerId).toBe('v2');
    expect(overlayReducer(s2, { type: 'remove', id: 'v2' }).stageLayerId).toBeNull();
  });
  it('ステージ以外を消してもステージは変わらず・存在しない id は同じ参照', () => {
    const s = { layers: [layer('v1', 'video'), layer('a', 'audio')], stageLayerId: 'v1' };
    expect(overlayReducer(s, { type: 'remove', id: 'a' }).stageLayerId).toBe('v1');
    expect(overlayReducer(s, { type: 'remove', id: 'zzz' })).toBe(s);
  });
  it('setLoop は該当層だけ変え、変化が無ければ同じ参照', () => {
    const s = { layers: [layer('a', 'audio'), layer('b', 'audio', 2)], stageLayerId: null };
    const s2 = overlayReducer(s, { type: 'setLoop', id: 'a', loop: false });
    expect(s2.layers.map((l) => l.loop)).toEqual([false, true]);
    expect(overlayReducer(s, { type: 'setLoop', id: 'a', loop: true })).toBe(s);
  });
  it('setStage は video のみ・audio や存在しない id は無視', () => {
    const s = {
      layers: [layer('v1', 'video'), layer('v2', 'video', 2), layer('a', 'audio', 3)],
      stageLayerId: 'v1'
    };
    expect(overlayReducer(s, { type: 'setStage', id: 'v2' }).stageLayerId).toBe('v2');
    expect(overlayReducer(s, { type: 'setStage', id: 'a' })).toBe(s);
    expect(overlayReducer(s, { type: 'setStage', id: 'zzz' })).toBe(s);
  });
  it('clear は全部消す・空なら同じ参照', () => {
    const s = { layers: [layer('v1', 'video')], stageLayerId: 'v1' };
    expect(overlayReducer(s, { type: 'clear' })).toEqual(empty);
    expect(overlayReducer(empty, { type: 'clear' })).toBe(empty);
  });
});

describe('nextStageCandidate', () => {
  it('除く id 以外の video の先頭', () => {
    const layers = [layer('a', 'audio'), layer('v1', 'video'), layer('v2', 'video', 2)];
    expect(nextStageCandidate(layers, 'v1')).toBe('v2');
    expect(nextStageCandidate([layer('a', 'audio')], 'x')).toBeNull();
  });
});
