import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMockPurchaseContent } from '../../../test-utils/mockContent';
import { createMockContentDetail } from '../../../test-utils/mockContentDetail';
import { DEFAULT_BOX_STYLE } from '../../../types/dashboard';
import type { ContentSingleWidget as ContentSingleWidgetConfig } from '../../../types/dashboard';
import type { Content } from '../../../types/ui';

vi.mock('../../../services/api', () => ({
  api: { getContents: vi.fn(), getContent: vi.fn() }
}));

import { api } from '../../../services/api';
import type { PaginatedResponse } from '../../../services/api/types';
import { resetWidgetContentsForTest } from '../../../hooks/useWidgetContents';
import { resetContentDetailCacheForTest } from '../../../utils/contentDetailCache';
import { ContentSingleWidget } from './ContentSingleWidget';

const mockGetContents = vi.mocked(api.getContents);
const mockGetContent = vi.mocked(api.getContent);

const page = (items: Content[]): PaginatedResponse<Content> => ({
  items,
  page: 1,
  pageSize: items.length,
  totalCount: items.length,
  totalPages: 1
});

const slideContents = [
  createMockPurchaseContent({ id: 1, title: 'アルファ', thumbnailUrl: '/t/1.jpg' }),
  createMockPurchaseContent({ id: 2, title: 'ベータ', thumbnailUrl: '/t/2.jpg' }),
  createMockPurchaseContent({ id: 3, title: 'ガンマ', thumbnailUrl: '/t/3.jpg' })
];

function makeWidget(over: Partial<ContentSingleWidgetConfig> = {}): ContentSingleWidgetConfig {
  return {
    id: 'w1',
    type: 'content-single',
    layout: { x: 0, y: 0, w: 6, h: 4 },
    style: DEFAULT_BOX_STYLE,
    mode: 'fixed',
    contentId: null,
    query: '',
    limit: 20,
    order: 'sequential',
    intervalSec: 10,
    transition: 'fade',
    fit: 'cover',
    showTitle: false,
    ...over
  };
}

function renderWidget(over: Partial<ContentSingleWidgetConfig> = {}, isEditing = false) {
  return render(
    <MemoryRouter initialEntries={['/dashboards/d1']}>
      <ContentSingleWidget widget={makeWidget(over)} isEditing={isEditing} />
    </MemoryRouter>
  );
}

/** 今どの作品が出ているか。画像の alt はタイトル（showTitle に関係なく付く） */
const currentTitle = () => screen.getByRole('img').getAttribute('alt');

/** fake timer 下で fetch の then チェーンを流し切る */
async function flushFetch() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

/** document.visibilityState はゲッターなので defineProperty で差し替える */
function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state
  });
  fireEvent(document, new Event('visibilitychange'));
}

beforeEach(() => {
  vi.clearAllMocks();
  resetWidgetContentsForTest();
  resetContentDetailCacheForTest();
  mockGetContents.mockResolvedValue(page(slideContents));
  mockGetContent.mockResolvedValue(
    createMockContentDetail({ id: 11, title: '固定の作品', thumbnailUrl: '/t/11.jpg' })
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  setVisibility('visible');
});

describe('ContentSingleWidget: 固定表示', () => {
  it('contentId の作品を1件取得して大きく飾る', async () => {
    renderWidget({ mode: 'fixed', contentId: 11 });

    const img = await screen.findByRole('img', { name: '固定の作品' });
    expect(img).toHaveAttribute('src', '/t/11.jpg');
    expect(mockGetContent).toHaveBeenCalledWith(11);
    // 固定表示では候補一覧は引かない
    expect(mockGetContents).not.toHaveBeenCalled();
  });

  it('編集中に作品未選択なら次に何をすればよいか分かる空状態を出す', () => {
    renderWidget({ mode: 'fixed', contentId: null }, true);

    expect(screen.getByText('作品を選んでください')).toBeInTheDocument();
    expect(mockGetContent).not.toHaveBeenCalled();
  });

  // 公開した盤を開いた人には設定パネルが無い。触れないものへの案内は出さない
  it('閲覧中は作品未選択でも編集者向けの案内を出さない', () => {
    renderWidget({ mode: 'fixed', contentId: null }, false);

    expect(screen.queryByText('作品を選んでください')).not.toBeInTheDocument();
    expect(screen.queryByText(/設定パネル/)).not.toBeInTheDocument();
  });

  it('サムネイルが無い作品は種別プレースホルダーに落とす', async () => {
    mockGetContent.mockResolvedValue(
      createMockContentDetail({ id: 11, title: '無サムネ', thumbnailUrl: null })
    );
    renderWidget({ mode: 'fixed', contentId: 11 });

    expect(await screen.findByTestId('content-type-placeholder')).toBeInTheDocument();
  });

  it('クリックで作品ページへ行けるようにする', async () => {
    renderWidget({ mode: 'fixed', contentId: 11 });

    await screen.findByRole('img', { name: '固定の作品' });
    expect(screen.getByRole('link')).toHaveAttribute('href', '/contents/11');
  });

  // 同じ原因のエラーが ContentListWidget では赤く出る。箱によって色が変わると誤解を招く
  it('取得に失敗したらエラーを出す（色は作品リストと揃える）', async () => {
    mockGetContent.mockRejectedValue(new Error('boom'));
    renderWidget({ mode: 'fixed', contentId: 11 });

    expect(await screen.findByText('作品の取得に失敗しました')).toHaveClass('text-destructive');
  });
});

describe('ContentSingleWidget: スライドショー', () => {
  it('intervalSec ごとに次の作品へ切り替え、最後まで行ったら先頭へ戻る', async () => {
    vi.useFakeTimers();
    renderWidget({ mode: 'slideshow', intervalSec: 5 });
    await flushFetch();

    expect(currentTitle()).toBe('アルファ');
    act(() => vi.advanceTimersByTime(5000));
    expect(currentTitle()).toBe('ベータ');
    act(() => vi.advanceTimersByTime(5000));
    expect(currentTitle()).toBe('ガンマ');
    act(() => vi.advanceTimersByTime(5000));
    expect(currentTitle()).toBe('アルファ');
  });

  it('タブが背面の間はタイマーを止め、戻ったら再開する', async () => {
    vi.useFakeTimers();
    renderWidget({ mode: 'slideshow', intervalSec: 5 });
    await flushFetch();
    expect(currentTitle()).toBe('アルファ');

    setVisibility('hidden');
    act(() => vi.advanceTimersByTime(60_000));
    expect(currentTitle()).toBe('アルファ');

    setVisibility('visible');
    act(() => vi.advanceTimersByTime(5000));
    expect(currentTitle()).toBe('ベータ');
  });

  it('order=random は候補をシャッフルし、以降は同じ順で回り続ける', async () => {
    // Fisher-Yates の乱数を固定して決定的にする（0 は「常に先頭と入れ替える」）
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.useFakeTimers();
    renderWidget({ mode: 'slideshow', intervalSec: 5, order: 'random' });
    await flushFetch();

    const firstCycle: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      firstCycle.push(currentTitle());
      act(() => vi.advanceTimersByTime(5000));
    }
    // 全件を1回ずつ通るが、取得順そのままではない
    expect([...firstCycle].sort()).toEqual(['アルファ', 'ガンマ', 'ベータ']);
    expect(firstCycle).not.toEqual(['アルファ', 'ベータ', 'ガンマ']);

    // 候補が変わらない限り並びは安定（描画のたびに引き直さない）
    const secondCycle: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      secondCycle.push(currentTitle());
      act(() => vi.advanceTimersByTime(5000));
    }
    expect(secondCycle).toEqual(firstCycle);
  });

  // 0件は「未設定」ではなく**見ている人の文脈での結果**。閲覧者にも意味があるので隠さない
  it('候補が0件なら閲覧中でも空状態を出す', async () => {
    mockGetContents.mockResolvedValue(page([]));
    renderWidget({ mode: 'slideshow' }, false);

    expect(await screen.findByText('作品がありません')).toBeInTheDocument();
  });

  it('候補の取得に失敗したらエラーを出す（色は作品リストと揃える）', async () => {
    mockGetContents.mockRejectedValue(new Error('boom'));
    renderWidget({ mode: 'slideshow' });

    expect(await screen.findByText('作品の取得に失敗しました')).toHaveClass('text-destructive');
  });
});

describe('ContentSingleWidget: 見た目', () => {
  beforeEach(() => {
    mockGetContent.mockResolvedValue(
      createMockContentDetail({ id: 11, title: '固定の作品', thumbnailUrl: '/t/11.jpg' })
    );
  });

  it('fit=cover は切り抜き、contain は全体を収める', async () => {
    const { unmount } = renderWidget({ mode: 'fixed', contentId: 11, fit: 'cover' });
    expect(await screen.findByRole('img')).toHaveClass('object-cover');
    unmount();

    renderWidget({ mode: 'fixed', contentId: 11, fit: 'contain' });
    await waitFor(() => expect(screen.getByRole('img')).toHaveClass('object-contain'));
  });

  it('showTitle でタイトルの重ね表示を出し分ける', async () => {
    const { unmount } = renderWidget({ mode: 'fixed', contentId: 11, showTitle: true });
    expect(await screen.findByTestId('content-single-title')).toHaveTextContent('固定の作品');
    unmount();

    renderWidget({ mode: 'fixed', contentId: 11, showTitle: false });
    await screen.findByRole('img');
    expect(screen.queryByTestId('content-single-title')).not.toBeInTheDocument();
  });

  it('切り替え効果は none で無効、fade は動きを減らす設定を尊重する', async () => {
    const { unmount } = renderWidget({ mode: 'fixed', contentId: 11, transition: 'none' });
    expect(await screen.findByTestId('content-single-slide')).not.toHaveClass('animate-in');
    unmount();

    renderWidget({ mode: 'fixed', contentId: 11, transition: 'fade' });
    const slide = await screen.findByTestId('content-single-slide');
    expect(slide).toHaveClass('animate-in', 'fade-in', 'motion-reduce:animate-none');
  });
});
