import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerAttributeListBody } from './ViewerAttributeListBody';
import type { PageAttribute, PageAttributeInput } from '../../../types/pageAttribute';
import type { ComicInfo } from '../../../types/comicInfo';

// VirtuosoGrid は jsdom で動かないため、シンプルなリストにモック
vi.mock('react-virtuoso', () => ({
  VirtuosoGrid: ({
    totalCount,
    itemContent
  }: {
    totalCount: number;
    itemContent: (i: number) => React.ReactNode;
  }) => (
    <div>
      {Array.from({ length: totalCount }, (_, i) => (
        <div key={i}>{itemContent(i)}</div>
      ))}
    </div>
  )
}));

vi.mock('../../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`
  }
}));

function attr(page: number, over: Partial<PageAttribute> = {}): PageAttribute {
  return { page, type: null, doublePage: null, bookmark: null, ...over };
}

type Save = (page: number, input: PageAttributeInput) => Promise<boolean>;

function setup(over: { list?: PageAttribute[]; comicInfo?: ComicInfo; save?: Save } = {}) {
  const save = vi.fn<Save>(over.save ?? (() => Promise.resolve(true)));
  render(
    <ViewerAttributeListBody
      contentId={1}
      totalPages={3}
      currentPage={1}
      comicInfo={over.comicInfo ?? null}
      pageAttrs={{ list: over.list ?? [], save }}
    />
  );
  return { save };
}

/** サムネイルは data-page を持つボタン（トグルも aria-pressed を持つため索引がずれる） */
function thumb(page: number): HTMLElement {
  return screen.getAllByRole('button').filter((b) => b.hasAttribute('data-page'))[page - 1];
}

afterEach(() => {
  Reflect.deleteProperty(document, 'elementFromPoint');
  vi.unstubAllGlobals();
});

function pointerEvent(type: string, x: number): PointerEvent {
  const ev = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 0 });
  Object.defineProperty(ev, 'pointerId', { value: 1, configurable: true });
  Object.defineProperty(ev, 'pointerType', { value: 'mouse', configurable: true });
  Object.defineProperty(ev, 'button', { value: 0, configurable: true });
  return ev;
}

/** src/hooks/useTouchSurface.test.ts の mockMatchMedia と同形 */
function mockMatchMedia(isCoarse: boolean) {
  const mql = {
    matches: isCoarse,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  };
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mql));
  return mql;
}

describe('ViewerAttributeListBody', () => {
  it('サムネイルを選ぶと「選択中 N ページ」が増え、種別を選んで適用すると選択ページ分 save が呼ばれる', async () => {
    const user = userEvent.setup();
    const { save } = setup();

    await user.click(thumb(1));
    await user.click(thumb(3));
    expect(screen.getByText(/選択中/).textContent).toBe('選択中 2 / 3 ページ');

    await user.click(screen.getByRole('combobox', { name: '種別' }));
    await user.click(screen.getByRole('option', { name: '本編' }));
    await user.click(screen.getByRole('button', { name: '2 ページに適用' }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save).toHaveBeenCalledWith(1, { type: 'Story' });
    expect(save).toHaveBeenCalledWith(3, { type: 'Story' });
    expect(await screen.findByText('2 ページに適用しました')).toBeInTheDocument();
  });

  // 章題は一括の対象外なので、消去でも bookmark キーを送らない（送ると章題まで消える）
  it('全選択 → 消すは type と doublePage の 2 キーだけ送る', async () => {
    const user = userEvent.setup();
    const { save } = setup();

    await user.click(screen.getByRole('button', { name: '全選択' }));
    await user.click(screen.getByRole('button', { name: '種別と単独表示を消す' }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(3));
    for (const [, input] of save.mock.calls) {
      expect(Object.keys(input).sort()).toEqual(['doublePage', 'type']);
      expect(input).toEqual({ type: null, doublePage: null });
    }
  });

  it('失敗したページは件数と再試行が出て、再試行は失敗分だけ再送する', async () => {
    const user = userEvent.setup();
    const { save } = setup({ save: (page) => Promise.resolve(page !== 2) });

    await user.click(screen.getByRole('button', { name: '全選択' }));
    await user.click(screen.getByRole('combobox', { name: '単独表示' }));
    await user.click(screen.getByRole('option', { name: '見開き可' }));
    await user.click(screen.getByRole('button', { name: '3 ページに適用' }));

    expect(await screen.findByText('1 ページが失敗しました')).toBeInTheDocument();
    save.mockClear();

    await user.click(screen.getByRole('button', { name: '再試行' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith(2, { doublePage: false });
  });

  it('DB 行と cbz 由来のバッジがサムネイルに出る（cbz 由来は title で見分けられる）', () => {
    setup({
      list: [attr(1, { type: 'FrontCover' })],
      comicInfo: {
        direction: null,
        pages: [{ page: 3, type: 'Story', doublePage: false }],
        toc: []
      }
    });
    expect(screen.getByText('表紙')).toBeInTheDocument();
    expect(screen.getByText('本編')).toBeInTheDocument();
    expect(screen.getByTitle('cbz の ComicInfo 由来')).toBeInTheDocument();
  });

  it('全ページ成功で適用すると適用したページの選択が外れ、完了の文言は残る', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(thumb(1));
    await user.click(thumb(3));
    await user.click(screen.getByRole('combobox', { name: '種別' }));
    await user.click(screen.getByRole('option', { name: '本編' }));
    await user.click(screen.getByRole('button', { name: '2 ページに適用' }));

    expect(await screen.findByText('2 ページに適用しました')).toBeInTheDocument();
    expect(screen.getByText(/選択中/).textContent).toBe('選択中 0 / 3 ページ');
    expect(thumb(1)).toHaveAttribute('aria-pressed', 'false');
    expect(thumb(3)).toHaveAttribute('aria-pressed', 'false');
  });

  // 一部失敗では選択を残す（種別を変えて全体にやり直す操作を壊さない。再試行の導線は進捗側にある）
  it('一部失敗のときは選択がそのまま残る', async () => {
    const user = userEvent.setup();
    setup({ save: (page) => Promise.resolve(page !== 2) });

    await user.click(screen.getByRole('button', { name: '全選択' }));
    await user.click(screen.getByRole('combobox', { name: '種別' }));
    await user.click(screen.getByRole('option', { name: '本編' }));
    await user.click(screen.getByRole('button', { name: '3 ページに適用' }));

    expect(await screen.findByText('1 ページが失敗しました')).toBeInTheDocument();
    expect(screen.getByText(/選択中/).textContent).toBe('選択中 3 / 3 ページ');
  });

  it('「種別と単独表示を消す」も全ページ成功なら選択が外れる', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: '全選択' }));
    await user.click(screen.getByRole('button', { name: '種別と単独表示を消す' }));

    expect(await screen.findByText('3 ページに適用しました')).toBeInTheDocument();
    expect(screen.getByText(/選択中/).textContent).toBe('選択中 0 / 3 ページ');
  });

  it('再試行で残りが全て成功したら、残っていた選択も外れる', async () => {
    const user = userEvent.setup();
    const { save } = setup({ save: (page) => Promise.resolve(page !== 2) });

    await user.click(screen.getByRole('button', { name: '全選択' }));
    await user.click(screen.getByRole('combobox', { name: '種別' }));
    await user.click(screen.getByRole('option', { name: '本編' }));
    await user.click(screen.getByRole('button', { name: '3 ページに適用' }));
    expect(await screen.findByText('1 ページが失敗しました')).toBeInTheDocument();

    save.mockImplementation(() => Promise.resolve(true));
    await user.click(screen.getByRole('button', { name: '再試行' }));

    expect(await screen.findByText('1 ページに適用しました')).toBeInTheDocument();
    expect(screen.getByText(/選択中/).textContent).toBe('選択中 0 / 3 ページ');
  });

  it('ルートはコンテナ（SP 判定はビューポートでなくモーダル自身の幅）', () => {
    setup();
    expect(screen.getByTestId('attribute-list-body').className).toContain('@container');
  });

  it('pointer:coarse なら「なぞって選択」トグルが出て、押すとグリッドに touch-none が付く', async () => {
    const user = userEvent.setup();
    mockMatchMedia(true);
    setup();
    const toggle = screen.getByRole('button', { name: 'なぞって選択' });
    const wrapper = screen.getByTestId('attribute-list-body').querySelector('.min-h-0.flex-1')
      ?.firstElementChild as HTMLElement;
    expect(wrapper.className).not.toContain('touch-none');
    await user.click(toggle);
    expect(wrapper.className).toContain('touch-none');
  });

  it('pointer:fine（stub しない）では「なぞって選択」トグルが出ない', () => {
    setup();
    expect(screen.queryByRole('button', { name: 'なぞって選択' })).toBeNull();
  });

  it('page 1 → 3 をドラッグすると「選択中 3 / 3 ページ」になる', () => {
    setup();
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      writable: true,
      value: (x: number) => (x === 5 ? thumb(1) : x === 25 ? thumb(3) : null)
    });
    act(() => {
      thumb(1).dispatchEvent(pointerEvent('pointerdown', 5));
      thumb(3).dispatchEvent(pointerEvent('pointermove', 25)); // 4px 以上移動
      thumb(3).dispatchEvent(pointerEvent('pointerup', 25));
    });
    expect(screen.getByText(/選択中/).textContent).toBe('選択中 3 / 3 ページ');
  });

  it('page 1 → 3 → 1 と戻すと「選択中 1 / 3 ページ」になる', () => {
    setup();
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      writable: true,
      value: (x: number) => (x === 5 ? thumb(1) : x === 25 ? thumb(3) : null)
    });
    act(() => {
      thumb(1).dispatchEvent(pointerEvent('pointerdown', 5));
      thumb(3).dispatchEvent(pointerEvent('pointermove', 25)); // 4px 以上移動、page3 まで開始
      thumb(1).dispatchEvent(pointerEvent('pointermove', 5)); // page1 へ戻す
      thumb(1).dispatchEvent(pointerEvent('pointerup', 5));
    });
    expect(screen.getByText(/選択中/).textContent).toBe('選択中 1 / 3 ページ');
  });
});
