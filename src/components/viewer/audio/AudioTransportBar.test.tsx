import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AudioTransportBar } from './AudioTransportBar';
import { createMockController } from '../../../test-utils/mockAudioQueue';
import { LOOP_OFF, type LoopRange } from '../../../utils/loopRange';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';

function makeLoop(range: LoopRange = LOOP_OFF): UseLoopRangeResult {
  return {
    range,
    toggle: vi.fn(),
    startFromBookmark: vi.fn(),
    nudge: vi.fn(),
    clear: vi.fn(),
    noteWrap: vi.fn()
  };
}

function renderBar(over: Partial<Parameters<typeof AudioTransportBar>[0]> = {}) {
  const props = {
    c: createMockController(),
    onPrev: vi.fn(),
    onNext: vi.fn(),
    hasPrev: true,
    hasNext: true,
    repeatMode: 'none' as const,
    onCycleRepeat: vi.fn(),
    fallbackDurationMs: null,
    trackError: null,
    loop: makeLoop(),
    ...over
  };
  render(<AudioTransportBar {...props} />);
  return props;
}

describe('AudioTransportBar', () => {
  it('再生ボタンで togglePlay が呼ばれる', () => {
    const props = renderBar();
    fireEvent.click(screen.getByRole('button', { name: '再生' }));
    expect(props.c.togglePlay).toHaveBeenCalled();
  });

  it('再生中は一時停止ボタンになる', () => {
    renderBar({ c: createMockController({ playing: true }) });
    expect(screen.getByRole('button', { name: '一時停止' })).toBeInTheDocument();
  });

  it('前へ / 次へで onPrev / onNext が呼ばれる', () => {
    const props = renderBar();
    fireEvent.click(screen.getByRole('button', { name: '前のトラック' }));
    fireEvent.click(screen.getByRole('button', { name: '次のトラック' }));
    expect(props.onPrev).toHaveBeenCalled();
    expect(props.onNext).toHaveBeenCalled();
  });

  it('シーク・音量スライダーが描画される', () => {
    // 未再生部（トラック）の視認性は index.css の --muted トークン階調で担保する方針に変更したため、
    // 個別 className での色上書きは撤去済み（docs/lessons.md「サーフェストークンは階調を持たせる」参照）
    renderBar();
    const sliders = document.querySelectorAll('[data-slot=slider]');
    expect(sliders.length).toBe(2);
  });

  it('シークバーだけホバー時に指カーソルになるクラスを付与する（音量は対象外）', () => {
    renderBar();
    expect(document.querySelector('[data-slot=slider][aria-label="シーク"]')).toHaveClass(
      'cursor-pointer'
    );
    expect(document.querySelector('[data-slot=slider][aria-label="音量"]')).not.toHaveClass(
      'cursor-pointer'
    );
  });

  it('シークバーだけ見た目を変えずにクリック判定を広げる（padding + 相殺マージン、音量は対象外）', () => {
    renderBar();
    // padding だけだと下段ボタン行との間隔が伸びるため、負マージンと対で入っていることを保証する
    expect(document.querySelector('[data-slot=slider][aria-label="シーク"]')).toHaveClass(
      'py-2',
      '-my-2'
    );
    expect(document.querySelector('[data-slot=slider][aria-label="音量"]')).not.toHaveClass('py-2');
  });

  it('次が無いとき次へボタンは disabled', () => {
    renderBar({ hasNext: false });
    expect(screen.getByRole('button', { name: '次のトラック' })).toBeDisabled();
  });

  it('現在位置と長さを mm:ss で表示する', () => {
    renderBar({ c: createMockController({ currentTime: 30, duration: 180 }) });
    expect(screen.getByText('0:30')).toBeInTheDocument();
    expect(screen.getByText('3:00')).toBeInTheDocument();
  });

  it('duration 未取得時は fallbackDurationMs を表示に使う', () => {
    renderBar({ c: createMockController({ duration: 0 }), fallbackDurationMs: 240000 });
    expect(screen.getByText('4:00')).toBeInTheDocument();
  });

  it('ミュートボタンで toggleMute が呼ばれる', () => {
    const props = renderBar();
    fireEvent.click(screen.getByRole('button', { name: 'ミュート' }));
    expect(props.c.toggleMute).toHaveBeenCalled();
  });

  it('リピートボタンで onCycleRepeat が呼ばれる', () => {
    const props = renderBar();
    fireEvent.click(screen.getByRole('button', { name: 'リピート: なし' }));
    expect(props.onCycleRepeat).toHaveBeenCalled();
  });

  it('リピートモードに応じたラベルを表示する', () => {
    renderBar({ repeatMode: 'one' });
    expect(screen.getByRole('button', { name: 'リピート: 1曲' })).toBeInTheDocument();
  });

  it('キーボードシーク後も位置表示が凍結せず currentTime に追従する', () => {
    // Radix（react-slider 1.6 まで）はキーボード操作時 onValueCommit → onValueChange の順で発火し、
    // commit でクリアした scrub が直後の change で再セットされ表示が固まった不具合の回帰テスト
    const props = {
      c: createMockController({ currentTime: 58, duration: 60 }),
      onPrev: vi.fn(),
      onNext: vi.fn(),
      hasPrev: true,
      hasNext: true,
      repeatMode: 'none' as const,
      onCycleRepeat: vi.fn(),
      fallbackDurationMs: null,
      trackError: null,
      loop: makeLoop()
    };
    const { rerender } = render(<AudioTransportBar {...props} />);
    const seekThumb = screen.getAllByRole('slider')[0];
    fireEvent.keyDown(seekThumb, { key: 'ArrowRight' });
    expect(props.c.seek).toHaveBeenCalled();
    // トラックが切り替わった想定で currentTime が更新されたら表示も追従する
    rerender(
      <AudioTransportBar {...props} c={createMockController({ currentTime: 0, duration: 30 })} />
    );
    expect(screen.getByText('0:00')).toBeInTheDocument();
  });

  it('trackError があればエラーメッセージを表示する', () => {
    renderBar({ trackError: 'このトラックはブラウザで再生できません' });
    expect(screen.getByText('このトラックはブラウザで再生できません')).toBeInTheDocument();
  });

  describe('A-B 区間リピート', () => {
    it('A-B ボタンを描画し、押すと loop.toggle が呼ばれる', () => {
      const loop = makeLoop();
      renderBar({ loop });
      fireEvent.click(screen.getByRole('button', { name: 'A 点を打つ' }));
      expect(loop.toggle).toHaveBeenCalledTimes(1);
    });

    it('A 待ち（armed）では A-B ボタンの aria-label が「B 点を打つ」になる', () => {
      renderBar({ loop: makeLoop({ phase: 'armed', a: 10, b: null, count: 0 }) });
      expect(screen.getByRole('button', { name: 'B 点を打つ' })).toBeInTheDocument();
    });

    it('looping では A-B ボタンの aria-label が「ループを解除」になる', () => {
      renderBar({ loop: makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 }) });
      expect(screen.getByRole('button', { name: 'ループを解除' })).toBeInTheDocument();
    });

    it('looping 中だけループ編集行（A/B フィールド）が出る', () => {
      renderBar({ loop: makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 }) });
      expect(screen.getAllByText('A')).toHaveLength(1);
      expect(screen.getAllByText('B')).toHaveLength(1);
    });

    it('off / armed ではループ編集行が出ない', () => {
      renderBar({ loop: makeLoop(LOOP_OFF) });
      expect(screen.queryByText('A')).not.toBeInTheDocument();

      renderBar({ loop: makeLoop({ phase: 'armed', a: 10, b: null, count: 0 }) });
      expect(screen.queryByRole('button', { name: '解除' })).not.toBeInTheDocument();
    });

    it('onOpenDetail を渡さなければ「詳細調整」は出ない', () => {
      renderBar({ loop: makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 }) });
      expect(screen.queryByRole('button', { name: '詳細調整' })).not.toBeInTheDocument();
    });

    it('onOpenDetail を渡すと「詳細調整」が出て、押すと呼ばれる', () => {
      const onOpenDetail = vi.fn();
      renderBar({ loop: makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 }), onOpenDetail });
      fireEvent.click(screen.getByRole('button', { name: '詳細調整' }));
      expect(onOpenDetail).toHaveBeenCalledTimes(1);
    });

    it('解除ボタンで loop.clear が呼ばれ、以後ループ行が消える想定の状態になる', () => {
      const loop = makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 });
      renderBar({ loop });
      fireEvent.click(screen.getByRole('button', { name: '解除' }));
      expect(loop.clear).toHaveBeenCalledTimes(1);
    });

    it('[−][+] ステッパーで loop.nudge が edge/dir 付きで呼ばれる', () => {
      const loop = makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 });
      renderBar({ loop });
      fireEvent.click(screen.getByRole('button', { name: 'A を 0.1 秒 進める' }));
      expect(loop.nudge).toHaveBeenCalledWith('a', 1);
      fireEvent.click(screen.getByRole('button', { name: 'B を 0.1 秒 戻す' }));
      expect(loop.nudge).toHaveBeenCalledWith('b', -1);
    });

    it('onSaveBookmark を渡していないため「しおりとして保存」ボタンは出ない', () => {
      renderBar({ loop: makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 }) });
      expect(
        screen.queryByRole('button', { name: 'ブックマークとして保存' })
      ).not.toBeInTheDocument();
    });

    it('onSaveBookmark を渡すと「しおりとして保存」ボタンが出て、押すと呼ばれる（第15段）', () => {
      const onSaveBookmark = vi.fn();
      renderBar({
        loop: makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 }),
        onSaveBookmark
      });
      fireEvent.click(screen.getByRole('button', { name: 'ブックマークとして保存' }));
      expect(onSaveBookmark).toHaveBeenCalledTimes(1);
    });
  });
});
