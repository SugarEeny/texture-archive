import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CompletionListsPanel } from './CompletionListsPanel';
import { api } from '../../services/api';
import type { CompletionListConfig } from '../../types/ui';

vi.mock('../../services/api', () => ({
  api: {
    getCompletionListsConfig: vi.fn(),
    updateCompletionListsConfig: vi.fn()
  }
}));

const mockApi = api as unknown as {
  getCompletionListsConfig: ReturnType<typeof vi.fn>;
  updateCompletionListsConfig: ReturnType<typeof vi.fn>;
};

const defaultLists: CompletionListConfig[] = [
  {
    id: 'v',
    name: 'バリアント',
    relation: 'variants',
    enabled: true,
    hideIfEmpty: true,
    showWhen: [],
    limit: 20
  },
  {
    id: 's',
    name: 'シリーズ',
    relation: 'series',
    enabled: true,
    hideIfEmpty: true,
    showWhen: [],
    limit: 20
  }
];

beforeEach(() => {
  vi.clearAllMocks();
  mockApi.getCompletionListsConfig.mockResolvedValue(defaultLists);
  mockApi.updateCompletionListsConfig.mockResolvedValue([]);
});

describe('CompletionListsPanel', () => {
  it('読み込み中はスピナーまたはローディング表示がある', () => {
    mockApi.getCompletionListsConfig.mockReturnValue(new Promise(() => {}));
    render(<CompletionListsPanel />);
    expect(screen.getByRole('status', { name: '読み込み中' })).toBeInTheDocument();
  });

  it('取得後にリスト名が表示される', async () => {
    render(<CompletionListsPanel />);
    await waitFor(() => expect(screen.getByText('バリアント')).toBeInTheDocument());
    expect(screen.getByText('シリーズ')).toBeInTheDocument();
  });

  it('「リスト追加」ボタンがある', async () => {
    render(<CompletionListsPanel />);
    await waitFor(() => screen.getByText('バリアント'));
    expect(screen.getByRole('button', { name: /リスト追加/ })).toBeInTheDocument();
  });

  it('enabled トグルをクリックすると updateCompletionListsConfig が呼ばれる', async () => {
    render(<CompletionListsPanel />);
    await waitFor(() => screen.getByText('バリアント'));

    // 最初のリストの enabled スイッチをクリック
    const toggles = screen.getAllByRole('switch');
    fireEvent.click(toggles[0]);

    await waitFor(() => expect(mockApi.updateCompletionListsConfig).toHaveBeenCalled());
    const called = mockApi.updateCompletionListsConfig.mock.calls[0][0] as CompletionListConfig[];
    expect(called[0].enabled).toBe(false);
  });

  it('削除ボタンをクリックすると updateCompletionListsConfig が呼ばれてリストが減る', async () => {
    render(<CompletionListsPanel />);
    await waitFor(() => screen.getByText('バリアント'));

    const deleteButtons = screen.getAllByRole('button', { name: /削除/ });
    fireEvent.click(deleteButtons[0]);

    await waitFor(() => expect(mockApi.updateCompletionListsConfig).toHaveBeenCalled());
    const called = mockApi.updateCompletionListsConfig.mock.calls[0][0] as CompletionListConfig[];
    expect(called).toHaveLength(1);
    expect(called[0].id).toBe('s');
  });
});
