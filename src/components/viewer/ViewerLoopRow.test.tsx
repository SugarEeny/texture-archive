import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerLoopRow } from './ViewerLoopRow';
import { loopLengthLabel, type LoopRange } from '../../utils/loopRange';

const LOOPING: LoopRange = { phase: 'looping', a: 10, b: 34.7, count: 12 };
const OFF: LoopRange = { phase: 'off', a: null, b: null, count: 0 };
const ARMED: LoopRange = { phase: 'armed', a: 10, b: null, count: 0 };

describe('ViewerLoopRow', () => {
  it('phase !== looping なら何も描かない', () => {
    const { container: offContainer } = render(
      <ViewerLoopRow
        range={OFF}
        onNudge={vi.fn()}
        onSaveBookmark={vi.fn()}
        onClear={vi.fn()}
        stepLabel='1 コマ'
      />
    );
    expect(offContainer.firstChild).toBeNull();

    const { container: armedContainer } = render(
      <ViewerLoopRow
        range={ARMED}
        onNudge={vi.fn()}
        onSaveBookmark={vi.fn()}
        onClear={vi.fn()}
        stepLabel='1 コマ'
      />
    );
    expect(armedContainer.firstChild).toBeNull();
  });

  it('通常表示: A/B フィールドと長さラベル、保存・解除ボタン（テキスト付き）を出す', () => {
    render(
      <ViewerLoopRow
        range={LOOPING}
        onNudge={vi.fn()}
        onSaveBookmark={vi.fn()}
        onClear={vi.fn()}
        stepLabel='1 コマ'
      />
    );
    expect(screen.getAllByText('A')).toHaveLength(1);
    expect(screen.getAllByText('B')).toHaveLength(1);
    expect(screen.getByText(loopLengthLabel(LOOPING))).toBeInTheDocument();
    expect(screen.getByText('ブックマークとして保存')).toBeInTheDocument();
    expect(screen.getByText('解除')).toBeInTheDocument();
  });

  it('長さラベルは「長さ 0:24.7 · 12 回」の形で出る', () => {
    render(
      <ViewerLoopRow
        range={LOOPING}
        onNudge={vi.fn()}
        onSaveBookmark={vi.fn()}
        onClear={vi.fn()}
        stepLabel='1 コマ'
      />
    );
    expect(screen.getByText('長さ 0:24.7 · 12 回')).toBeInTheDocument();
  });

  it('compact: 長さラベルを省き、保存・解除はアイコンのみ（テキストなし・aria-label はある）', () => {
    render(
      <ViewerLoopRow
        range={LOOPING}
        onNudge={vi.fn()}
        onSaveBookmark={vi.fn()}
        onClear={vi.fn()}
        stepLabel='1 コマ'
        compact
      />
    );
    expect(screen.queryByText(loopLengthLabel(LOOPING))).not.toBeInTheDocument();
    expect(screen.queryByText('ブックマークとして保存')).not.toBeInTheDocument();
    expect(screen.queryByText('解除')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ブックマークとして保存' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '解除' })).toBeInTheDocument();
  });

  it('onNudge は edge/dir を伴って呼ばれる', () => {
    const onNudge = vi.fn();
    render(
      <ViewerLoopRow
        range={LOOPING}
        onNudge={onNudge}
        onSaveBookmark={vi.fn()}
        onClear={vi.fn()}
        stepLabel='1 コマ'
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'A を 1 コマ 進める' }));
    expect(onNudge).toHaveBeenCalledWith('a', 1);
    fireEvent.click(screen.getByRole('button', { name: 'B を 1 コマ 戻す' }));
    expect(onNudge).toHaveBeenCalledWith('b', -1);
  });

  it('狭い幅では長さラベルとボタンの文字を畳む（390px で行があふれないように）', () => {
    render(
      <ViewerLoopRow
        range={LOOPING}
        onNudge={vi.fn()}
        onClear={vi.fn()}
        onSaveBookmark={vi.fn()}
        stepLabel='0.1 秒'
      />
    );
    // 長さと文字ラベルは sm 未満で hidden。aria-label は残るのでボタンは押せる
    expect(screen.getByText(/^長さ /)).toHaveClass('hidden', 'sm:inline');
    expect(screen.getByText('解除')).toHaveClass('hidden', 'sm:inline');
    expect(screen.getByText('ブックマークとして保存')).toHaveClass('hidden', 'sm:inline');
    expect(screen.getByRole('button', { name: '解除' })).toBeInTheDocument();
  });

  it('onSaveBookmark 未指定では「しおりとして保存」ボタンが出ない（解除は出る）', () => {
    render(
      <ViewerLoopRow range={LOOPING} onNudge={vi.fn()} onClear={vi.fn()} stepLabel='1 コマ' />
    );
    expect(
      screen.queryByRole('button', { name: 'ブックマークとして保存' })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '解除' })).toBeInTheDocument();
  });

  it('保存・解除ボタンでそれぞれ onSaveBookmark / onClear が呼ばれる', () => {
    const onSaveBookmark = vi.fn();
    const onClear = vi.fn();
    render(
      <ViewerLoopRow
        range={LOOPING}
        onNudge={vi.fn()}
        onSaveBookmark={onSaveBookmark}
        onClear={onClear}
        stepLabel='1 コマ'
      />
    );
    fireEvent.click(screen.getByText('ブックマークとして保存'));
    expect(onSaveBookmark).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('解除'));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('onOpenDetail があるときだけ「詳細調整」ボタンを出し、押すと呼ぶ', () => {
    const onOpenDetail = vi.fn();
    const { rerender } = render(
      <ViewerLoopRow range={LOOPING} onNudge={vi.fn()} onClear={vi.fn()} stepLabel='1 コマ' />
    );
    expect(screen.queryByRole('button', { name: '詳細調整' })).not.toBeInTheDocument();
    rerender(
      <ViewerLoopRow
        range={LOOPING}
        onNudge={vi.fn()}
        onClear={vi.fn()}
        onOpenDetail={onOpenDetail}
        stepLabel='1 コマ'
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '詳細調整' }));
    expect(onOpenDetail).toHaveBeenCalledTimes(1);
    expect(screen.getByText('詳細調整')).toBeInTheDocument();
  });

  it('compact の「詳細調整」はアイコンのみ（テキストなし・aria-label はある）', () => {
    render(
      <ViewerLoopRow
        range={LOOPING}
        onNudge={vi.fn()}
        onClear={vi.fn()}
        onOpenDetail={vi.fn()}
        stepLabel='1 コマ'
        compact
      />
    );
    expect(screen.getByRole('button', { name: '詳細調整' })).toBeInTheDocument();
    expect(screen.queryByText('詳細調整')).not.toBeInTheDocument();
  });
});
