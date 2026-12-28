import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ProcessingInfo } from '../../../hooks/useProcessingStatus';
import { createMockPurchaseContent } from '../../../test-utils/mockContent';
import { resetCardVariantStoreForTest } from '../../../utils/cardVariantStore';
import { resetContentListsStoreForTest } from '../../../utils/contentListsStore';
import { DEFAULT_BOX_STYLE } from '../../../types/dashboard';
import type { ContentListWidget as ContentListWidgetConfig } from '../../../types/dashboard';
import type { Content } from '../../../types/ui';

// アップロードキュー Context を張らずにサムネを描くためのモック（ContentTile.test.tsx と同じ）
vi.mock('../../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: (): ProcessingInfo | null => null
}));

vi.mock('../../../services/api', () => ({
  api: { getContents: vi.fn(), putNewBadgeSetting: vi.fn() }
}));

import { api } from '../../../services/api';
import type { PaginatedResponse } from '../../../services/api/types';
import { resetWidgetContentsForTest } from '../../../hooks/useWidgetContents';
import { ContentListWidget } from './ContentListWidget';
import { resetNewBadgeSettingForTest } from '../../../utils/newBadgeSettingStore';
import { seedNewBadgeSetting } from '../../../test-utils/seedNewBadgeSetting';

const mockGetContents = vi.mocked(api.getContents);

const page = (items: Content[]): PaginatedResponse<Content> => ({
  items,
  page: 1,
  pageSize: items.length,
  totalCount: items.length,
  totalPages: 1
});

// サムネ URL を入れるのは、タイルがサムネ無しのときタイトルをプレースホルダーの
// caption として出す（ContentTile の showTitle=false 時の代替表示）ため。
// 画像がある状態にしないと showTitle の出し分けを検証できない
const contents = [
  createMockPurchaseContent({
    id: 11,
    title: '作品アルファ',
    publisherName: 'テスト出版',
    platformName: 'テストストア',
    price: 1200,
    currency: 'JPY',
    maturity: 'r18',
    type: 'manga',
    thumbnailUrl: '/thumbnails/11.jpg',
    createdAt: '2026-08-01T00:00:00.000Z'
  }),
  createMockPurchaseContent({
    id: 12,
    title: '作品ベータ',
    publisherName: '別出版',
    thumbnailUrl: '/thumbnails/12.jpg'
  })
];

function makeWidget(overrides: Partial<ContentListWidgetConfig> = {}): ContentListWidgetConfig {
  return {
    id: 'w1',
    type: 'content-list',
    layout: { x: 0, y: 0, w: 6, h: 4 },
    style: DEFAULT_BOX_STYLE,
    query: 'ct=manga&sort=accessedAt:desc',
    limit: 4,
    display: 'tile',
    showTitle: true,
    showBadge: true,
    ...overrides
  };
}

/** クリックでの遷移先を読むためのプローブ（カード類は href を持たず navigate する） */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid='location'>{location.pathname}</div>;
}

function renderWidget(overrides: Partial<ContentListWidgetConfig> = {}) {
  return render(
    <MemoryRouter initialEntries={['/dashboards/d1']}>
      <ContentListWidget widget={makeWidget(overrides)} />
      <LocationProbe />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetWidgetContentsForTest();
  // カードはバリアント表示位置を、★はマイリスト集合をモジュールストアから読む
  resetCardVariantStoreForTest();
  resetContentListsStoreForTest();
  resetNewBadgeSettingForTest();
  mockGetContents.mockResolvedValue(page(contents));
});

describe('ContentListWidget: 新着バッジ', () => {
  it('新着の作品にだけ「新着」が出る（ダッシュボード経路）', async () => {
    await seedNewBadgeSetting();
    mockGetContents.mockResolvedValue(
      page([{ ...contents[1], createdAt: new Date().toISOString() }, contents[0]])
    );
    renderWidget({ display: 'tile' });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
    expect(screen.getAllByText('新着')).toHaveLength(1);
  });
});

describe('ContentListWidget: 表示形式', () => {
  it('card は作品一覧のカード（ContentCard）をそのまま並べる', async () => {
    renderWidget({ display: 'card' });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));

    expect(screen.getByTestId('content-list-widget')).toHaveAttribute('data-display', 'card');
    // 一覧のカード固有の部品: サムネ（CardThumbnail）と右カラムのメタ（ContentCardMeta）
    expect(screen.getAllByTestId('card-thumbnail')).toHaveLength(2);
    expect(screen.getByText('作品アルファ')).toBeInTheDocument();
    expect(screen.getByText('テスト出版')).toBeInTheDocument();
    expect(screen.getAllByTestId('price')[0]).toHaveTextContent('¥1,200');
    expect(screen.getAllByTestId('platform-name')[0]).toHaveTextContent('テストストア');
  });

  it('row は作品一覧のリスト行（ContentRow）をそのまま並べ、タイトル・作者・バッジを出す', async () => {
    renderWidget({ display: 'row' });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));

    expect(screen.getByTestId('content-list-widget')).toHaveAttribute('data-display', 'row');
    // 行固有の部品: 静止サムネ + 情報エリア（ContentRow の row-info）
    expect(screen.getAllByTestId('row-info')).toHaveLength(2);
    expect(screen.getByText('作品アルファ')).toBeInTheDocument();
    expect(screen.getByText('テスト出版')).toBeInTheDocument();
    expect(screen.getAllByText('manga').length).toBeGreaterThan(0);
    expect(screen.getByText('r18')).toBeInTheDocument();
    // カードのサムネ（カルーセル・シーク付き）は行では使わない
    expect(screen.queryByTestId('card-thumbnail')).not.toBeInTheDocument();
  });

  it('tile は 1:1 サムネを敷き詰め、補助情報は出さない', async () => {
    renderWidget({ display: 'tile' });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));

    expect(screen.getByTestId('content-list-widget')).toHaveAttribute('data-display', 'tile');
    expect(screen.getAllByTestId('row-thumbnail')).toHaveLength(2);
    expect(screen.getByText('作品アルファ')).toBeInTheDocument();
    expect(screen.queryByTestId('row-info')).not.toBeInTheDocument();
    expect(screen.queryByText('テスト出版')).not.toBeInTheDocument();
  });

  it('項目のクリックで作品ページ（/contents/:id）へ遷移する', async () => {
    renderWidget({ display: 'card' });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));

    fireEvent.click(screen.getAllByRole('article')[0]);
    expect(screen.getByTestId('location')).toHaveTextContent('/contents/11');
  });
});

// showTitle / showBadge は作品一覧と同じくタイル表示の設定（contentsView.tile.*）
describe('ContentListWidget: タイルの表示切替', () => {
  it('showTitle: false でタイトルを出さない', async () => {
    renderWidget({ display: 'tile', showTitle: false });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));

    expect(screen.queryByText('作品アルファ')).not.toBeInTheDocument();
  });

  it('showBadge: true で種別・maturity バッジを出す', async () => {
    renderWidget({ display: 'tile', showBadge: true });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));

    expect(screen.getAllByText('manga').length).toBeGreaterThan(0);
    expect(screen.getByText('r18')).toBeInTheDocument();
  });

  it('showBadge: false でバッジを出さない', async () => {
    renderWidget({ display: 'tile', showBadge: false });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));

    expect(screen.queryByText('r18')).not.toBeInTheDocument();
    expect(screen.queryByText('manga')).not.toBeInTheDocument();
  });
});

describe('ContentListWidget: 状態', () => {
  it('取得中はスケルトンを出す', () => {
    mockGetContents.mockReturnValue(new Promise(() => {}));
    renderWidget();

    expect(screen.getAllByTestId('widget-skeleton-item').length).toBeGreaterThan(0);
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('スケルトンは表示形式ごとに実項目と同じ骨格を出す', () => {
    mockGetContents.mockReturnValue(new Promise(() => {}));
    renderWidget({ display: 'row' });

    // 行スケルトンはサムネ枠 + テキスト行を持つ（1本の帯だと本描画で高さが跳ねる）
    const first = screen.getAllByTestId('widget-skeleton-item')[0];
    expect(first.querySelectorAll('div').length).toBeGreaterThan(1);
  });

  it('0件なら控えめな空状態を出す', async () => {
    mockGetContents.mockResolvedValue(page([]));
    renderWidget();

    expect(await screen.findByText('作品がありません')).toBeInTheDocument();
  });

  it('取得に失敗したらエラーを1行で出す', async () => {
    mockGetContents.mockRejectedValue(new Error('boom'));
    renderWidget();

    expect(await screen.findByText('作品の取得に失敗しました')).toBeInTheDocument();
  });
});
