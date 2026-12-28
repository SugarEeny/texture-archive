import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AudioBookmarkListBody } from './AudioBookmarkListBody';
import type { ContentDetailBookmark, ContentDetailFile } from '../../../types/ui';

function makeBm(over: Partial<ContentDetailBookmark> = {}): ContentDetailBookmark {
  return {
    id: 1,
    fileIndex: 0,
    positionStart: 24000,
    positionEnd: null,
    comment: null,
    createdAt: new Date().toISOString(),
    ...over
  };
}

function makeFile(over: Partial<ContentDetailFile> = {}): ContentDetailFile {
  return { fileIndex: 0, fileName: '01.mp3', length: 252000, fileSize: null, ...over };
}

const files = [
  makeFile({ fileIndex: 0, trackTitle: 'オープニング' }),
  makeFile({ fileIndex: 2, fileName: '03.mp3', trackTitle: '夜明けの坂道' })
];

type Over = Partial<React.ComponentProps<typeof AudioBookmarkListBody>>;

function setup(over: Over = {}) {
  const fns = {
    onPlay: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onAdd: vi.fn().mockResolvedValue(undefined),
    onLoop: vi.fn()
  };
  render(
    <AudioBookmarkListBody
      bookmarks={[]}
      annotations={new Map()}
      files={files}
      playingFileIndex={0}
      currentMs={42000}
      {...fns}
      {...over}
    />
  );
  return fns;
}

// SP（右列が 48rem 未満）では詳細ペインが CSS で隠れる。jsdom は @container を解かないので差し替える
function hidePane() {
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    const style = real(el, pseudo);
    return el instanceof HTMLElement && el.dataset.testid === 'bookmark-detail-pane'
      ? ({ ...style, display: 'none' } as CSSStyleDeclaration)
      : style;
  });
}

const rows = () =>
  [...document.querySelectorAll('[data-bookmark-id]')].map((li) =>
    li.getAttribute('data-bookmark-id')
  );

describe('AudioBookmarkListBody', () => {
  afterEach(() => vi.restoreAllMocks());

  it('0 件: 空状態から今の時刻に追加する', async () => {
    const { onAdd } = setup();
    expect(screen.getByText('ブックマークはまだありません')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '今の時刻（0:42）をブックマーク' }));
    expect(onAdd).toHaveBeenCalledWith(42000);
  });

  it('0 件でほかの作品の再生中（onAdd 無し）は追加ボタンを出さない', () => {
    setup({ onAdd: undefined, playingFileIndex: null });
    expect(screen.getByText('ほかの作品の再生中は追加できません。')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('帯は「N 件 · 曲順」で、トラック順 → 時刻順に並ぶ', () => {
    setup({
      bookmarks: [
        makeBm({ id: 1, fileIndex: 2, positionStart: 1000 }),
        makeBm({ id: 2, fileIndex: 0, positionStart: 90000 }),
        makeBm({ id: 3, fileIndex: 0, positionStart: 5000 })
      ]
    });
    expect(screen.getByText(/3 件 · 曲順/)).toBeInTheDocument();
    expect(rows()).toEqual(['3', '2', '1']);
  });

  it('2 段目にトラック名が出る', () => {
    setup({ bookmarks: [makeBm({ fileIndex: 2, comment: 'サビ前' })] });
    expect(screen.getByText(/夜明けの坂道 · サビ前/)).toBeInTheDocument();
  });

  it('▶ はそのしおりで onPlay（詳細は開かない）', async () => {
    const bm = makeBm({ id: 5 });
    const { onPlay } = setup({ bookmarks: [bm] });
    await userEvent.click(screen.getByRole('button', { name: '0:24 から再生' }));
    expect(onPlay).toHaveBeenCalledWith(bm);
    expect(screen.getByText('行を選ぶと詳細を表示します')).toBeInTheDocument();
  });

  it('今のトラックで今の時刻に当たる行だけ「再生中」、別トラックの同じ時刻は当たらない', () => {
    setup({
      currentMs: 25000,
      bookmarks: [
        makeBm({ id: 1, fileIndex: 0, positionStart: 24000 }),
        makeBm({ id: 2, fileIndex: 2, positionStart: 24000 })
      ]
    });
    expect(document.querySelector('[data-bookmark-id="1"]')).toHaveAttribute('data-current');
    expect(document.querySelector('[data-bookmark-id="2"]')).not.toHaveAttribute('data-current');
  });

  it('ほかの作品の再生中は「再生中」も「現在地へ」も出さない', () => {
    setup({ playingFileIndex: null, bookmarks: [makeBm({ positionStart: 24000 })] });
    expect(document.querySelector('[data-current]')).toBeNull();
    expect(screen.queryByRole('button', { name: /現在地へ/ })).toBeNull();
  });

  it('行を選ぶと詳細。範囲で今のトラックならループ再生で onLoop(開始, 終了)', async () => {
    const { onLoop } = setup({
      bookmarks: [makeBm({ positionStart: 75000, positionEnd: 122000 })]
    });
    await userEvent.click(screen.getByRole('button', { name: '1:15 – 2:02 を選ぶ' }));
    const pane = screen.getByTestId('bookmark-detail-pane');
    expect(within(pane).getByText('47.00 秒の範囲')).toBeInTheDocument();
    await userEvent.click(within(pane).getByRole('button', { name: /ループ再生/ }));
    expect(onLoop).toHaveBeenCalledWith(75000, 122000);
  });

  it('別トラックの範囲にはループ再生を出さない', async () => {
    setup({ bookmarks: [makeBm({ fileIndex: 2, positionStart: 75000, positionEnd: 122000 })] });
    await userEvent.click(screen.getByRole('button', { name: '1:15 – 2:02 を選ぶ' }));
    expect(screen.queryByRole('button', { name: /ループ再生/ })).toBeNull();
  });

  it('詳細の削除は元のしおりで onDelete', async () => {
    const bm = makeBm({ id: 7 });
    const { onDelete } = setup({ bookmarks: [bm] });
    await userEvent.click(screen.getByRole('button', { name: '0:24 を選ぶ' }));
    await userEvent.click(
      within(screen.getByTestId('bookmark-detail-pane')).getByRole('button', { name: '削除' })
    );
    expect(onDelete).toHaveBeenCalledWith(bm);
  });

  it('SP は行を押すとシートが出て、編集はシートを閉じてから onEdit', async () => {
    hidePane();
    const bm = makeBm({ id: 8 });
    const { onEdit } = setup({ bookmarks: [bm] });
    await userEvent.click(screen.getByRole('button', { name: '0:24 を選ぶ' }));
    const sheet = screen.getByTestId('unified-modal-content');
    await userEvent.click(within(sheet).getByRole('button', { name: /編集/ }));
    expect(onEdit).toHaveBeenCalledWith(bm);
    expect(screen.queryByTestId('unified-modal-content')).toBeNull();
  });

  describe('曲単体のブックマーク', () => {
    const whole = makeBm({ id: 10, fileIndex: 0, positionStart: 0, kind: 'file' });
    const point = makeBm({ id: 11, fileIndex: 0, positionStart: 5000 });
    const filterBtn = (name: string) => screen.getByRole('button', { name });

    it('曲単体が 0 件なら絞り込みを出さず「N 件 · 曲順」', () => {
      setup({ bookmarks: [point] });
      expect(screen.queryByRole('button', { name: /^すべて/ })).toBeNull();
      expect(screen.getByText(/1 件 · 曲順/)).toBeInTheDocument();
    });

    it('曲単体があれば帯が絞り込みになり、押した種類だけが並ぶ', async () => {
      setup({ bookmarks: [whole, point] });
      expect(filterBtn('すべて 2')).toHaveAttribute('aria-pressed', 'true');
      expect(rows()).toEqual(['10', '11']);
      await userEvent.click(filterBtn('曲のブックマーク 1'));
      expect(rows()).toEqual(['10']);
      await userEvent.click(filterBtn('位置・区間 1'));
      expect(rows()).toEqual(['11']);
    });

    it('選んだ行が絞り込みで消えたら未選択に戻る', async () => {
      setup({ bookmarks: [whole, point] });
      await userEvent.click(screen.getByRole('button', { name: '0:05 を選ぶ' }));
      expect(screen.getByTestId('bookmark-detail-pane')).toHaveTextContent('選択中のブックマーク');
      await userEvent.click(filterBtn('曲のブックマーク 1'));
      expect(screen.getByText('行を選ぶと詳細を表示します')).toBeInTheDocument();
    });

    it('曲単体の詳細から「この曲を頭から再生」で onPlay にそのしおり', async () => {
      const { onPlay } = setup({ bookmarks: [whole] });
      await userEvent.click(screen.getByRole('button', { name: '曲全体 を選ぶ' }));
      await userEvent.click(
        within(screen.getByTestId('bookmark-detail-pane')).getByRole('button', {
          name: 'この曲を頭から再生'
        })
      );
      expect(onPlay).toHaveBeenCalledWith(whole);
    });
  });

  it('0 件の空状態: onAddTrack があれば「この曲をブックマーク」も並ぶ', async () => {
    const onAddTrack = vi.fn();
    setup({ onAddTrack });
    await userEvent.click(screen.getByRole('button', { name: 'この曲をブックマーク' }));
    expect(onAddTrack).toHaveBeenCalledTimes(1);
  });

  it('0 件の空状態: onAddTrack が無ければ「この曲をブックマーク」は出さない', () => {
    setup();
    expect(screen.queryByRole('button', { name: 'この曲をブックマーク' })).toBeNull();
  });
});
