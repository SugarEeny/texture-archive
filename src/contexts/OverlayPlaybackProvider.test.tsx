// @vitest-environment jsdom
/**
 * OverlayPlaybackProvider: メインを止めずに音声の層を重ねる Provider。
 * 要素の生成順（autoplay → src）・拒否・解放・loop・メイン消失での全消去・
 * 進捗 API を呼ばないこと・Context value の参照安定を検証する。
 */
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OverlayPlaybackProvider } from './OverlayPlaybackProvider';
import {
  useOverlayActions,
  useOverlayActionsOptional,
  useOverlayState,
  useOverlayStateOptional
} from './OverlayPlaybackContext';
import { AudioQueueContext } from './PersistentAudioContext';
import type { AudioQueueContextValue } from './PersistentAudioContext';
import type { AudioQueueItem } from '../utils/audioQueue';
import { api } from '../services/api';
import { useOverlayMainItem } from './useOverlayMainItem';
import type { VideoSession } from './PersistentVideoContext';
import {
  MockPersistentVideoProvider,
  createMockPersistentVideoValue,
  createMockVideoSession
} from '../test-utils/mockPersistentVideo';

vi.mock('../services/api', () => ({
  api: {
    putVideoProgress: vi.fn(),
    getVideoProgress: vi.fn(),
    startViewSession: vi.fn(),
    beatViewSession: vi.fn()
  }
}));

function queueItem(contentId: number, fileIndex = 0): AudioQueueItem {
  return {
    contentId,
    fileIndex,
    kind: 'audio',
    fileName: null,
    durationMs: null,
    contentTitle: `作品${contentId}`,
    thumbnailUrl: null
  } as AudioQueueItem;
}

function queueValue(item: AudioQueueItem | null): AudioQueueContextValue {
  return { currentItem: item, currentDevice: item?.kind ?? null } as AudioQueueContextValue;
}

const input = (contentId: number, fileIndex = 0) => ({
  kind: 'audio' as const,
  contentId,
  fileIndex,
  title: `重ね${contentId}`,
  thumbnailUrl: null
});

describe('OverlayPlaybackProvider', () => {
  let created: HTMLAudioElement[];
  let setterLog: string[];
  const realCreate = document.createElement.bind(document);

  beforeEach(() => {
    created = [];
    setterLog = [];
    vi.clearAllMocks();
    // jsdom 未実装のメソッドの警告を出さない
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = realCreate(tag);
      if (tag === 'audio') {
        const audio = el as HTMLAudioElement;
        created.push(audio);
        let auto = false;
        let src = '';
        Object.defineProperty(audio, 'autoplay', {
          get: () => auto,
          set: (v: boolean) => {
            auto = v;
            setterLog.push('autoplay');
          }
        });
        Object.defineProperty(audio, 'src', {
          get: () => src,
          set: (v: string) => {
            src = v;
            setterLog.push('src');
          },
          configurable: true
        });
      }
      return el;
    }) as typeof document.createElement);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function setup(initial: AudioQueueItem | null) {
    let current = initial;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AudioQueueContext.Provider value={queueValue(current)}>
        <OverlayPlaybackProvider>{children}</OverlayPlaybackProvider>
      </AudioQueueContext.Provider>
    );
    const hook = renderHook(
      () => {
        const s = useOverlayState();
        const a = useOverlayActions();
        return { ...s, ...a, s, a };
      },
      { wrapper }
    );
    return {
      hook,
      setMain: (item: AudioQueueItem | null) => {
        current = item;
        hook.rerender();
      }
    };
  }

  it('Provider 外では Optional が null・必須版は throw', () => {
    const opt = renderHook(() => [useOverlayStateOptional(), useOverlayActionsOptional()]);
    expect(opt.result.current).toEqual([null, null]);
    expect(() => renderHook(() => useOverlayState())).toThrow();
    expect(() => renderHook(() => useOverlayActions())).toThrow();
  });

  it('add で <audio> が作られ autoplay → src の順に貼られる', () => {
    const { hook } = setup(queueItem(1));
    let res: unknown;
    act(() => {
      res = hook.result.current.addLayer(input(2, 3));
    });
    expect(res).toEqual({ ok: true });
    expect(created).toHaveLength(1);
    expect(setterLog).toEqual(['autoplay', 'src']);
    expect(created[0].autoplay).toBe(true);
    expect(created[0].src).toBe('/api/contents/2/audio/file?fileIndex=3');
    expect(created[0].loop).toBe(true);
    expect(hook.result.current.layers).toHaveLength(1);
    const id = hook.result.current.layers[0].id;
    expect(hook.result.current.getLayerElementRef(id).current).toBe(created[0]);
  });

  it('メインと同じ・重複・上限超過・メイン無しは拒否され要素が作られない', () => {
    const { hook } = setup(queueItem(1));
    const results: unknown[] = [];
    act(() => {
      results.push(hook.result.current.addLayer(input(1)));
      results.push(hook.result.current.addLayer(input(2)));
      results.push(hook.result.current.addLayer(input(2)));
      for (const n of [3, 4, 5]) hook.result.current.addLayer(input(n));
      results.push(hook.result.current.addLayer(input(6)));
    });
    expect(results).toEqual([
      { ok: false, reason: 'same-as-main' },
      { ok: true },
      { ok: false, reason: 'duplicate' },
      { ok: false, reason: 'limit' }
    ]);
    expect(created).toHaveLength(4);

    const none = setup(null);
    let r: unknown;
    act(() => {
      r = none.hook.result.current.addLayer(input(2));
    });
    expect(r).toEqual({ ok: false, reason: 'no-main' });
    expect(created).toHaveLength(4);
  });

  it('remove で src が外れ層が消える', () => {
    const { hook } = setup(queueItem(1));
    act(() => {
      hook.result.current.addLayer(input(2));
    });
    const id = hook.result.current.layers[0].id;
    const ref = hook.result.current.getLayerElementRef(id);
    const el = created[0];
    act(() => hook.result.current.removeLayer(id));
    expect(hook.result.current.layers).toHaveLength(0);
    expect(el.hasAttribute('src')).toBe(false);
    expect(ref.current).toBeNull();
  });

  it('setLoop が el.loop と層に反映される', () => {
    const { hook } = setup(queueItem(1));
    act(() => {
      hook.result.current.addLayer(input(2));
    });
    const id = hook.result.current.layers[0].id;
    act(() => hook.result.current.setLoop(id, false));
    expect(created[0].loop).toBe(false);
    expect(hook.result.current.layers[0].loop).toBe(false);
  });

  it('メインが無くなると層が全部消え、メインがある間は残る', () => {
    const { hook, setMain } = setup(queueItem(1));
    act(() => {
      hook.result.current.addLayer(input(2));
      hook.result.current.addLayer(input(3));
    });
    setMain(queueItem(4));
    expect(hook.result.current.layers).toHaveLength(2);
    setMain(null);
    expect(hook.result.current.layers).toHaveLength(0);
    expect(hook.result.current.mainItem).toBeNull();
    expect(created.every((a) => !a.hasAttribute('src'))).toBe(true);
  });

  it('メインの今の項目を導出する', () => {
    const { hook } = setup(queueItem(7, 2));
    expect(hook.result.current.mainItem).toEqual({ contentId: 7, fileIndex: 2 });
  });

  it('progress API を呼ばない', () => {
    const { hook } = setup(queueItem(1));
    act(() => {
      hook.result.current.addLayer(input(2));
    });
    act(() => hook.result.current.removeLayer(hook.result.current.layers[0].id));
    expect(api.putVideoProgress).not.toHaveBeenCalled();
    expect(api.startViewSession).not.toHaveBeenCalled();
  });

  it('無関係な再レンダーで状態・操作それぞれの Context value の参照が変わらない', () => {
    const { hook } = setup(queueItem(1));
    const { s, a } = hook.result.current;
    hook.rerender();
    expect(hook.result.current.s).toBe(s);
    expect(hook.result.current.a).toBe(a);
  });

  it('操作だけを読む消費者は、状態が変わっても再レンダーされない', () => {
    const counter = { renders: 0 };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AudioQueueContext.Provider value={queueValue(queueItem(1))}>
        <OverlayPlaybackProvider>{children}</OverlayPlaybackProvider>
      </AudioQueueContext.Provider>
    );
    const { result } = renderHook(
      () => {
        useEffect(() => {
          counter.renders += 1;
        });
        return useOverlayActions();
      },
      { wrapper }
    );
    const before = counter.renders;
    act(() => {
      result.current.addLayer(input(2));
    });
    act(() => {
      result.current.addLayer(input(3));
    });
    expect(counter.renders).toBe(before);
  });
});

/**
 * ビューアーへ戻ると orchestrator が音声のみの印の無いセッションで開き直す。メインの判定が
 * ミニプレイヤーの表示条件（PiP / キュー駆動 / 音声のみ）のままだと、その瞬間にメインが
 * 無くなり重ねた層が全部消える。メインは「動画セッションが鳴らす側か」で決める。
 */
describe('useOverlayMainItem（動画セッションがメイン）', () => {
  function renderMain(session: VideoSession | null, item: AudioQueueItem | null = null) {
    const video = createMockPersistentVideoValue({ session });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MockPersistentVideoProvider value={video}>
        <AudioQueueContext.Provider value={queueValue(item)}>{children}</AudioQueueContext.Provider>
      </MockPersistentVideoProvider>
    );
    return renderHook(() => useOverlayMainItem(), { wrapper }).result.current;
  }

  it('PiP でも音声のみでもない単発の動画セッション（ビューアーで見ている間）もメインになる', () => {
    const r = renderMain(createMockVideoSession({ contentId: 5, fileIndex: 1 }));
    expect(r.mode).toBe('video');
    expect(r.mainItem).toEqual({ contentId: 5, fileIndex: 1 });
  });

  it('キューが音声へ進んだ後のキュー駆動の動画セッションはメインにしない', () => {
    const r = renderMain(createMockVideoSession({ contentId: 5, queueDriven: true }), queueItem(8));
    expect(r.mode).toBe('audio');
    expect(r.mainItem).toEqual({ contentId: 8, fileIndex: 0 });
  });

  it('セッションもキューも無ければメインは無い', () => {
    expect(renderMain(null).mainItem).toBeNull();
  });
});
