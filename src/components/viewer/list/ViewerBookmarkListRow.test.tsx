import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerBookmarkListRow } from './ViewerBookmarkListRow';
import { makeBookmarkEntry as makeEntry } from '../../../test-utils/makeBookmarkEntry';

function setup(over: Partial<React.ComponentProps<typeof ViewerBookmarkListRow>> = {}) {
  const onSelect = vi.fn();
  const onGoto = vi.fn();
  render(
    <ul>
      <ViewerBookmarkListRow
        entry={makeEntry()}
        selected={false}
        current={false}
        onSelect={onSelect}
        onGoto={onGoto}
        {...over}
      />
    </ul>
  );
  return { onSelect, onGoto };
}

describe('ViewerBookmarkListRow', () => {
  it('data-bookmark-id を持つ', () => {
    setup({ entry: makeEntry({ id: 9 }) });
    expect(document.querySelector('[data-bookmark-id="9"]')).not.toBeNull();
  });

  it('サムネ（移動）と本体（選択）は兄弟のボタンで、入れ子にならない', () => {
    setup();
    const goto = screen.getByRole('button', { name: 'p.27 へ移動' });
    const pick = screen.getByRole('button', { name: 'p.27 を選ぶ' });
    expect(goto.parentElement).toBe(pick.parentElement);
    expect(goto.querySelector('button')).toBeNull();
    expect(pick.querySelector('button')).toBeNull();
  });

  it('サムネを押すと onGoto だけ、本体を押すと onSelect だけ呼ぶ', async () => {
    const { onSelect, onGoto } = setup({ entry: makeEntry({ id: 4 }) });
    await userEvent.click(screen.getByRole('button', { name: 'p.27 へ移動' }));
    expect(onGoto).toHaveBeenCalledTimes(1);
    expect(onGoto.mock.calls[0][0].id).toBe(4);
    expect(onSelect).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'p.27 を選ぶ' }));
    expect(onSelect).toHaveBeenCalledWith(4);
  });

  it('動画のサムネ aria-label は時刻', () => {
    setup({ entry: makeEntry({ kind: 'video', label: '3:15' }) });
    expect(screen.getByRole('button', { name: '3:15 へ移動' })).toBeInTheDocument();
  });

  it('選択中は bg-primary-soft・aria-pressed', () => {
    setup({ selected: true });
    expect(document.querySelector('li')).toHaveClass('bg-primary-soft');
    expect(screen.getByRole('button', { name: 'p.27 を選ぶ' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('現在地は面ではなく「表示中」の文字ラベル', () => {
    setup({ current: true });
    expect(screen.getByText('表示中')).toBeInTheDocument();
    expect(document.querySelector('li')).not.toHaveClass('bg-primary-soft');
  });

  it('現在地でなければ「表示中」を出さない', () => {
    setup();
    expect(screen.queryByText('表示中')).toBeNull();
  });

  it('範囲アイコン（aria-label 範囲）は範囲のときだけ', () => {
    setup({ entry: makeEntry({ isRange: true }) });
    expect(screen.getByRole('img', { name: '範囲' })).toBeInTheDocument();
  });

  it('範囲でなければアイコンを出さない', () => {
    setup();
    expect(screen.queryByRole('img', { name: '範囲' })).toBeNull();
  });

  it('タグは最大 2 つと「+N」・コメントを出す', () => {
    const tags = [1, 2, 3, 4].map((i) => ({ id: i, title: `タグ${i}` }));
    setup({ entry: makeEntry({ tags, comment: '比較する', score: 4 }) });
    expect(screen.getByText('タグ1')).toBeInTheDocument();
    expect(screen.getByText('タグ2')).toBeInTheDocument();
    expect(screen.queryByText('タグ3')).toBeNull();
    expect(screen.getByText('+2')).toBeInTheDocument();
    expect(screen.getByText('比較する')).toBeInTheDocument();
  });

  it('ホバーは暗幕と矢印だけ（吹き出しなし）で hover 可能端末と focus-visible のみ、SP では丸印と › に切り替わる', () => {
    setup();
    expect(screen.getByTestId('bookmark-thumb-scrim').className).toContain(
      '[@media(hover:hover)]:group-hover/thumb:opacity-100'
    );
    expect(screen.getByTestId('bookmark-thumb-scrim').className).toContain(
      'group-focus-visible/thumb:opacity-100'
    );
    expect(screen.queryByTestId('bookmark-thumb-tip')).toBeNull();
    expect(screen.getByTestId('bookmark-thumb-mark')).toHaveClass('hidden', '@max-3xl:flex');
    expect(document.querySelector('li')).toHaveClass('@max-3xl:h-15');
  });
});
