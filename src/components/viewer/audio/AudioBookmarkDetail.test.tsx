import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AudioBookmarkDetail } from './AudioBookmarkDetail';
import { makeBookmarkEntry } from '../../../test-utils/makeBookmarkEntry';

const entry = (over = {}) =>
  makeBookmarkEntry({
    id: 5,
    kind: 'audio',
    label: '1:15 – 2:02',
    detailLabel: '1:15.00 – 2:02.00',
    gotoLabel: '1:15 から再生',
    isRange: true,
    position: 75000,
    positionEnd: 122000,
    score: 4,
    tags: [{ id: 1, title: 'サビ' }],
    comment: '一行目\n二行目',
    track: { title: '第 3 曲', durationMs: 252000 },
    ...over
  });

function setup(over: Partial<React.ComponentProps<typeof AudioBookmarkDetail>> = {}, e = entry()) {
  const calls: string[] = [];
  const fns = {
    onPlay: vi.fn(),
    onLoop: vi.fn(),
    onEdit: vi.fn(() => calls.push('edit')),
    onDelete: vi.fn(),
    onClose: vi.fn(),
    closeSheet: vi.fn(() => calls.push('close'))
  };
  render(
    <AudioBookmarkDetail
      entry={e}
      layout='pane'
      playheadMs={null}
      current={false}
      canLoop={false}
      {...fns}
      {...over}
    />
  );
  return { ...fns, calls };
}

describe('AudioBookmarkDetail pane', () => {
  it('各表示を出す', () => {
    setup();
    expect(screen.getByText('選択中のブックマーク')).toBeInTheDocument();
    expect(screen.getAllByText('第 3 曲').length).toBeGreaterThan(0);
    // 見出しは一覧の行（秒で切り捨て）より細かい 1/100 秒の detailLabel
    expect(screen.getAllByText('1:15.00 – 2:02.00').length).toBeGreaterThan(0);
    expect(screen.getByText('47.00 秒の範囲')).toBeInTheDocument();
    expect(screen.getByText('0:00')).toBeInTheDocument();
    expect(screen.getAllByText('4:12')).toHaveLength(2);
    expect(screen.getByText('サビ')).toBeInTheDocument();
    expect(
      screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === '一行目\n二行目')
    ).toBeInTheDocument();
  });

  it('主ボタンで onPlay', async () => {
    const { onPlay } = setup();
    await userEvent.click(screen.getByRole('button', { name: '1:15 から再生' }));
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('canLoop が false ならループ無し、true なら onLoop', async () => {
    setup();
    expect(screen.queryByRole('button', { name: 'ループ再生' })).toBeNull();
  });

  it('canLoop true で onLoop', async () => {
    const { onLoop } = setup({ canLoop: true });
    await userEvent.click(screen.getByRole('button', { name: 'ループ再生' }));
    expect(onLoop).toHaveBeenCalledTimes(1);
  });

  it('編集は closeSheet の後に onEdit、削除は closeSheet を呼ばない', async () => {
    const { onEdit, onDelete, closeSheet, calls } = setup();
    await userEvent.click(screen.getByRole('button', { name: '編集' }));
    expect(calls).toEqual(['close', 'edit']);
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }));
    closeSheet.mockClear();
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledWith(5);
    expect(closeSheet).not.toHaveBeenCalled();
  });

  it('durationMs が null ならミニバー無し', () => {
    setup({}, entry({ track: { title: '第 3 曲', durationMs: null } }));
    expect(screen.queryByText('4:12')).toBeNull();
  });

  it('playheadMs があれば track-playhead が出る', () => {
    setup({ playheadMs: 100000 });
    expect(screen.getByTestId('track-playhead')).toBeInTheDocument();
  });

  it('playheadMs が null なら track-playhead は出ない', () => {
    setup();
    expect(screen.queryByTestId('track-playhead')).toBeNull();
  });
});

describe('AudioBookmarkDetail sheet', () => {
  it('掴み場所と current の「再生中」', () => {
    setup({ layout: 'sheet', current: true });
    expect(screen.getByTestId('bookmark-sheet-grab')).toBeInTheDocument();
    expect(screen.getByText('再生中')).toBeInTheDocument();
  });

  it('× で onClose', async () => {
    const { onClose } = setup({ layout: 'sheet' });
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('再生で onClose の後に onPlay', async () => {
    const order: string[] = [];
    const onClose = vi.fn(() => order.push('close'));
    const onPlay = vi.fn(() => order.push('play'));
    setup({ layout: 'sheet', onClose, onPlay });
    await userEvent.click(screen.getByRole('button', { name: '1:15 から再生' }));
    expect(order).toEqual(['close', 'play']);
  });

  it('ループ・編集・削除が文字つきで並ぶ', () => {
    setup({ layout: 'sheet', canLoop: true });
    expect(screen.getByRole('button', { name: 'ループ再生' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '編集' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '削除' })).toBeInTheDocument();
  });

  describe('AudioBookmarkDetail 曲単体', () => {
    const whole = () =>
      entry({
        label: '曲全体',
        gotoLabel: 'この曲を頭から再生',
        isRange: false,
        isWholeTrack: true,
        position: 0,
        positionEnd: null,
        score: null,
        tags: [],
        comment: null
      });

    it('pane: 見出しはアイコンだけ・説明文あり・範囲バーと時刻なし・主ボタンは頭から再生', async () => {
      const { onPlay } = setup({}, whole());
      expect(screen.queryByText('曲全体')).toBeNull();
      expect(screen.getByRole('img', { name: '曲全体' })).toBeInTheDocument();
      expect(
        screen.getByText('この曲そのものへの印です。時刻や区間は持ちません。')
      ).toBeInTheDocument();
      expect(screen.queryByText('0:00')).toBeNull();
      expect(screen.queryByRole('button', { name: /ループ再生/ })).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'この曲を頭から再生' }));
      expect(onPlay).toHaveBeenCalledTimes(1);
    });

    it('sheet: 主ボタンは「頭から再生」', () => {
      setup({ layout: 'sheet' }, whole());
      expect(screen.getByRole('button', { name: '頭から再生' })).toBeInTheDocument();
    });
  });
});
