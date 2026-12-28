import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ProcessingInfo } from '../../hooks/useProcessingStatus';
import { createMockPurchaseContent } from '../../test-utils/mockContent';
import type { Content } from '../../types/ui';

// サムネ（RowThumbnail）はアップロードキュー Context を読む。Provider を張らずに描くためのモック
// （ContentListWidget.test.tsx と同じ扱い）
vi.mock('../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: (): ProcessingInfo | null => null
}));

vi.mock('../../services/api', () => ({
  api: { getContents: vi.fn() }
}));

import { api } from '../../services/api';
import type { PaginatedResponse } from '../../services/api/types';
import { ContentPickerDialog, CONTENT_PICKER_MAX_RESULTS } from './ContentPickerDialog';

const mockGetContents = vi.mocked(api.getContents);

const page = (items: Content[]): PaginatedResponse<Content> => ({
  items,
  page: 1,
  pageSize: items.length,
  totalCount: items.length,
  totalPages: 1
});

const contents = [
  createMockPurchaseContent({
    id: 11,
    title: '作品アルファ',
    publisherName: 'テスト出版',
    thumbnailUrl: '/thumbnails/11.jpg'
  }),
  createMockPurchaseContent({ id: 12, title: '作品ベータ', publisherName: '別出版' })
];

function renderDialog(props: Partial<React.ComponentProps<typeof ContentPickerDialog>> = {}) {
  const onSelect = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <ContentPickerDialog
      open
      onOpenChange={onOpenChange}
      selectedId={null}
      onSelect={onSelect}
      {...props}
    />
  );
  return { onSelect, onOpenChange };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetContents.mockResolvedValue(page(contents));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ContentPickerDialog: 一覧', () => {
  it('開いた時点で候補を取得し、件数の上限を付けて問い合わせる', async () => {
    renderDialog();

    await waitFor(() => expect(mockGetContents).toHaveBeenCalledTimes(1));
    expect(mockGetContents).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, pageSize: CONTENT_PICKER_MAX_RESULTS })
    );
    expect(await screen.findByRole('button', { name: /作品アルファ/ })).toBeInTheDocument();
    // サムネ無しの作品は種別プレースホルダーに落ちる
    expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
  });

  it('閉じている間は取得しない', () => {
    renderDialog({ open: false });

    expect(mockGetContents).not.toHaveBeenCalled();
  });

  it('作品を押すと onSelect に ID を渡してダイアログを閉じる', async () => {
    const { onSelect, onOpenChange } = renderDialog();

    fireEvent.click(await screen.findByRole('button', { name: /作品ベータ/ }));

    // 選んだ作品の中身（platformType 等）も渡す。採録の「既存作品へ」が編集ページの種別に使う
    expect(onSelect).toHaveBeenCalledWith(12, expect.objectContaining({ id: 12 }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('選択中の作品が分かるようにする', async () => {
    renderDialog({ selectedId: 12 });

    await screen.findByRole('button', { name: /作品アルファ/ });
    expect(screen.getByRole('button', { name: /作品ベータ/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: /作品アルファ/ })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });
});

describe('ContentPickerDialog: 検索', () => {
  it('入力の途中では問い合わせず、デバウンス後に1回だけ searchQuery 付きで取得する', async () => {
    vi.useFakeTimers();
    renderDialog();
    // 初回取得（デバウンスは初期値を素通しする）を先に流し切る
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockGetContents).toHaveBeenCalledTimes(1);

    const input = screen.getByPlaceholderText('作品名で検索...');
    fireEvent.change(input, { target: { value: 'ドラ' } });
    fireEvent.change(input, { target: { value: 'ドラゴン' } });
    // まだ待ち時間の途中 — 打鍵のたびに投げない
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(mockGetContents).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(400);
      await Promise.resolve();
    });
    expect(mockGetContents).toHaveBeenCalledTimes(2);
    expect(mockGetContents).toHaveBeenLastCalledWith(
      expect.objectContaining({ searchQuery: 'ドラゴン' })
    );
  });

  it('検索結果が0件なら空状態を出す', async () => {
    renderDialog();
    await screen.findByRole('button', { name: /作品アルファ/ });

    mockGetContents.mockResolvedValue(page([]));
    fireEvent.change(screen.getByPlaceholderText('作品名で検索...'), {
      target: { value: 'みつからない' }
    });

    expect(await screen.findByText('該当する作品がありません')).toBeInTheDocument();
  });
});

describe('ContentPickerDialog: 状態', () => {
  it('取得中はスケルトンを出す', () => {
    mockGetContents.mockReturnValue(new Promise(() => {}));
    renderDialog();

    expect(screen.getAllByTestId('content-picker-skeleton').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /作品アルファ/ })).not.toBeInTheDocument();
  });

  it('1件も無ければ空状態を出す', async () => {
    mockGetContents.mockResolvedValue(page([]));
    renderDialog();

    expect(await screen.findByText('作品がありません')).toBeInTheDocument();
  });

  it('取得に失敗したらエラーを出す', async () => {
    mockGetContents.mockRejectedValue(new Error('boom'));
    renderDialog();

    expect(await screen.findByText('作品の取得に失敗しました')).toBeInTheDocument();
  });
});
