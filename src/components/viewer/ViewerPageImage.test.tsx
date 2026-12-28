import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { ViewerPageImage } from './ViewerPageImage';
import {
  ViewerPageSourceContext,
  type ViewerPageSourceValue
} from '../../contexts/ViewerPageSourceContext';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: {
    getContentPageUrl: vi.fn(
      (id: number, n: number, q?: string) => `/api/contents/${id}/page/${n}${q ? `?q=${q}` : ''}`
    ),
    describePageLoadFailure: vi.fn(),
    preflightDownload: vi.fn()
  }
}));
vi.mock('../../utils/triggerUrlDownload', () => ({ triggerUrlDownload: vi.fn() }));

const mockDescribe = vi.mocked(api.describePageLoadFailure);

beforeEach(() => {
  mockDescribe.mockReset();
  mockDescribe.mockReturnValue(new Promise(() => {})); // 既定は未解決（テストごとに必要なら上書き）
});

describe('ViewerPageImage', () => {
  it('image ビューでは <img> を、渡された属性のまま描く', () => {
    const imgRefProp = vi.fn();
    render(
      <ViewerPageImage
        contentId={1}
        page={3}
        quality='light'
        alt='ページ 3'
        className='max-h-full'
        style={{ width: 100, height: 200 }}
        loading='lazy'
        imgRef={imgRefProp}
      />
    );
    const img = screen.getByAltText('ページ 3') as HTMLImageElement;
    expect(img.src).toContain('/api/contents/1/page/3?q=light');
    expect(img.className).toBe('max-h-full');
    expect(img.style.width).toBe('100px');
    expect(img.style.height).toBe('200px');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.draggable).toBe(false); // 既定値
  });

  it('draggable を明示指定できる', () => {
    render(<ViewerPageImage contentId={1} page={1} alt='ページ 1' draggable imgRef={vi.fn()} />);
    expect((screen.getByAltText('ページ 1') as HTMLImageElement).draggable).toBe(true);
  });

  it('onLoad は内部の状態更新に加えて呼び出し側のコールバックも呼ぶ', () => {
    const onLoad = vi.fn();
    render(
      <ViewerPageImage contentId={1} page={1} alt='ページ 1' onLoad={onLoad} imgRef={vi.fn()} />
    );
    fireEvent.load(screen.getByAltText('ページ 1'));
    expect(onLoad).toHaveBeenCalledTimes(1);
  });

  it('imgRef へ委譲し、アンマウント時に返された cleanup を呼ぶ', () => {
    const cleanup = vi.fn();
    const imgRefProp = vi.fn(() => cleanup);
    const { unmount } = render(
      <ViewerPageImage contentId={1} page={1} alt='ページ 1' imgRef={imgRefProp} />
    );
    const img = screen.getByAltText('ページ 1');
    expect(imgRefProp).toHaveBeenCalledWith(img);

    unmount();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('onError で ViewerPageError（見出し）を表示し、img は表示しない', async () => {
    render(<ViewerPageImage contentId={1} page={1} alt='ページ 1' imgRef={vi.fn()} />);
    fireEvent.error(screen.getByAltText('ページ 1'));

    await waitFor(() => expect(screen.getByText('この画像は表示できません')).toBeInTheDocument());
    expect(screen.queryByAltText('ページ 1')).toBeNull();
  });

  it('エラー時のラッパは img と同じ style（寸法）を保つ', async () => {
    const { container } = render(
      <ViewerPageImage
        contentId={1}
        page={1}
        alt='ページ 1'
        style={{ width: 120, height: 80 }}
        imgRef={vi.fn()}
      />
    );
    fireEvent.error(screen.getByAltText('ページ 1'));
    await waitFor(() => expect(screen.getByText('この画像は表示できません')).toBeInTheDocument());

    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.style.width).toBe('120px');
    expect(wrapper.style.height).toBe('80px');
  });

  it('page が変わると、前ページの error を新しい src へ持ち込まない（同期的に img に戻る）', async () => {
    const { rerender } = render(
      <ViewerPageImage contentId={1} page={1} alt='ページ 1' imgRef={vi.fn()} />
    );
    fireEvent.error(screen.getByAltText('ページ 1'));
    await waitFor(() => expect(screen.getByText('この画像は表示できません')).toBeInTheDocument());

    rerender(<ViewerPageImage contentId={1} page={2} alt='ページ 2' imgRef={vi.fn()} />);

    expect(screen.queryByText('この画像は表示できません')).toBeNull();
    expect(screen.getByAltText('ページ 2')).toBeInTheDocument();
  });

  describe('psd-placeholder ビュー（未表示の psd ページ）', () => {
    it('ViewerPsdPlaceholder を描き、ボタン押下で pageSource.reveal(page) を呼ぶ', () => {
      const reveal = vi.fn();
      const pageSource: ViewerPageSourceValue = {
        viewFor: () => ({ kind: 'psd-placeholder', fileName: 'a.psd', meta: '100 × 200' }),
        reveal,
        downloadUrlFor: () => null
      };
      render(
        <ViewerPageSourceContext.Provider value={pageSource}>
          <ViewerPageImage contentId={1} page={7} alt='ページ 7' imgRef={vi.fn()} />
        </ViewerPageSourceContext.Provider>
      );
      expect(screen.getByText('a.psd')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /この PSD を表示する/ }));
      expect(reveal).toHaveBeenCalledWith(7);
    });
  });

  describe('表示済み psd ページの読み込み中（image ビュー + psdName あり）', () => {
    function renderPsdImage() {
      const pageSource: ViewerPageSourceValue = {
        viewFor: () => ({ kind: 'image', src: '/api/contents/1/page/1', psdName: 'a.psd' }),
        reveal: vi.fn(),
        downloadUrlFor: () => null
      };
      return render(
        <ViewerPageSourceContext.Provider value={pageSource}>
          <ViewerPageImage contentId={1} page={1} alt='ページ 1' imgRef={vi.fn()} />
        </ViewerPageSourceContext.Provider>
      );
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('読み込み中（150ms 後）は ViewerPsdLoading を重ね、img は invisible にする（取得自体は走る）', () => {
      renderPsdImage();
      act(() => {
        vi.advanceTimersByTime(150);
      });
      expect(screen.getByText('a.psd を読み込み中…')).toBeInTheDocument();
      const img = screen.getByAltText('ページ 1');
      expect(img.className).toContain('invisible');
      expect((img as HTMLImageElement).src).toContain('/api/contents/1/page/1');
    });

    it('img が読み込み完了すると ViewerPsdLoading が消え、invisible が外れる', () => {
      renderPsdImage();
      act(() => {
        vi.advanceTimersByTime(150);
      });
      fireEvent.load(screen.getByAltText('ページ 1'));
      expect(screen.queryByText(/読み込み中/)).toBeNull();
      expect(screen.getByAltText('ページ 1').className).not.toContain('invisible');
    });
  });
});
