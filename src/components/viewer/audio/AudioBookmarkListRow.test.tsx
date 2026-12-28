import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AudioBookmarkListRow } from './AudioBookmarkListRow';
import { makeBookmarkEntry } from '../../../test-utils/makeBookmarkEntry';

const entry = (over = {}) =>
  makeBookmarkEntry({
    id: 5,
    kind: 'audio',
    label: '1:15 – 2:02',
    gotoLabel: '1:15 から再生',
    isRange: true,
    position: 75000,
    positionEnd: 122000,
    track: { title: '第 3 曲', durationMs: 252000 },
    ...over
  });

function setup(over: Partial<React.ComponentProps<typeof AudioBookmarkListRow>> = {}) {
  const onSelect = vi.fn();
  const onPlay = vi.fn();
  render(
    <ul>
      <AudioBookmarkListRow
        entry={entry()}
        selected={false}
        current={false}
        onSelect={onSelect}
        onPlay={onPlay}
        {...over}
      />
    </ul>
  );
  return { onSelect, onPlay };
}

describe('AudioBookmarkListRow', () => {
  it('data-bookmark-id を持ち、再生と選択は兄弟のボタンで入れ子にならない', () => {
    setup();
    expect(document.querySelector('[data-bookmark-id="5"]')).not.toBeNull();
    const play = screen.getByRole('button', { name: '1:15 – 2:02 から再生' });
    const pick = screen.getByRole('button', { name: '1:15 – 2:02 を選ぶ' });
    expect(play.parentElement).toBe(pick.parentElement);
    expect(play.querySelector('button')).toBeNull();
    expect(pick.querySelector('button')).toBeNull();
  });

  it('▶ は onPlay だけ、本体は onSelect だけ呼ぶ', async () => {
    const { onSelect, onPlay } = setup();
    await userEvent.click(screen.getByRole('button', { name: '1:15 – 2:02 から再生' }));
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: '1:15 – 2:02 を選ぶ' }));
    expect(onSelect).toHaveBeenCalledWith(5);
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('現在行は「再生中」と data-current を出し、通常行は出さない', () => {
    setup({ current: true });
    expect(screen.getByText('再生中')).toBeInTheDocument();
    expect(document.querySelector('[data-current]')).not.toBeNull();
  });

  it('現在行でなければ「再生中」も data-current も無い', () => {
    setup();
    expect(screen.queryByText('再生中')).toBeNull();
    expect(document.querySelector('[data-current]')).toBeNull();
  });

  it('選択中は bg-primary-soft と aria-pressed', () => {
    setup({ selected: true });
    expect(document.querySelector('li')).toHaveClass('bg-primary-soft');
    expect(screen.getByRole('button', { name: '1:15 – 2:02 を選ぶ' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('トラック名を 2 段目に出す', () => {
    setup();
    expect(screen.getByText('第 3 曲')).toBeInTheDocument();
  });

  it('曲単体: アイコンの行で、▶ の名前は「この曲を頭から再生」', async () => {
    const { onPlay } = setup({
      entry: makeBookmarkEntry({
        id: 9,
        kind: 'audio',
        label: '曲全体',
        gotoLabel: 'この曲を頭から再生',
        isWholeTrack: true,
        track: { title: '第 3 曲', durationMs: 252000 }
      })
    });
    expect(screen.queryByText('曲全体')).toBeNull();
    expect(screen.getByRole('img', { name: '曲全体' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'この曲を頭から再生' }));
    expect(onPlay).toHaveBeenCalledTimes(1);
  });
});
