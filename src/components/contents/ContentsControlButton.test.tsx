import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ContentsControlButton } from './ContentsControlButton';
import { resetContentsViewStoreForTest, updateContentsView } from '../../utils/contentsViewStore';
import { resetFilterTagDataForTest } from '../../hooks/useFilterTagData';
import { resetCustomViewsForTest } from '../../utils/customViewsStore';
import { createMockCustomView } from '../../test-utils/mockCustomView';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: {
    getAllTags: vi.fn().mockResolvedValue([]),
    getTagCategories: vi.fn().mockResolvedValue([]),
    getTagSuggestions: vi.fn().mockResolvedValue([]),
    getCustomViews: vi.fn().mockResolvedValue([]),
    updateCustomViews: vi.fn().mockImplementation((views) => Promise.resolve(views))
  }
}));

function renderButton(initialEntries = ['/contents']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <ContentsControlButton />
    </MemoryRouter>
  );
}

const OPEN_BUTTON = /表示・絞り込み/;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetContentsViewStoreForTest();
  resetFilterTagDataForTest();
  resetCustomViewsForTest();
  vi.mocked(api.getCustomViews).mockResolvedValue([]);
});

describe('ContentsControlButton', () => {
  it('条件が無いときドットを出さない', () => {
    renderButton();
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toHaveAccessibleName(
      '表示・絞り込み'
    );
  });

  it('フィルタが効いているとドットを出す', () => {
    renderButton(['/contents?ct=manga']);
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toHaveAccessibleName(
      '表示・絞り込み（絞り込み中）'
    );
  });

  it('並び替えだけでもドットを出す', () => {
    renderButton(['/contents?sort=rating:desc']);
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toHaveAccessibleName(
      '表示・絞り込み（絞り込み中）'
    );
  });

  it('表示設定を変えただけではドットを出さない', () => {
    renderButton();
    act(() => {
      updateContentsView({ viewMode: 'tile' });
    });
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toHaveAccessibleName(
      '表示・絞り込み'
    );
  });

  it('検索語だけではドットを出さない', () => {
    renderButton(['/contents?q=漫画']);
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toHaveAccessibleName(
      '表示・絞り込み'
    );
  });

  // ビューを開いている間はドットの意味が「絞り込み中」から「未保存」へ変わる。
  // ビュー = 絞り込みが効いているのが常態なので、そのままだと点きっぱなしで情報を失う
  it('保存値どおりのビューを開いている間はドットを出さない', async () => {
    vi.mocked(api.getCustomViews).mockResolvedValue([createMockCustomView({ query: 'ct=manga' })]);
    renderButton(['/contents?view=view-1&ct=manga']);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: OPEN_BUTTON })).toHaveAccessibleName(
        '表示・絞り込み'
      )
    );
  });

  it('ビューに未保存の変更があるとドットを出す', async () => {
    vi.mocked(api.getCustomViews).mockResolvedValue([createMockCustomView({ query: 'ct=manga' })]);
    renderButton(['/contents?view=view-1&ct=game']);

    expect(
      await screen.findByRole('button', { name: '表示・絞り込み（未保存の変更あり）' })
    ).toBeInTheDocument();
  });

  it('ボタンを押すとドロワーが開き、もう一度押すと閉じる', async () => {
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole('button', { name: OPEN_BUTTON }));
    expect(await screen.findByRole('dialog', { name: '表示・絞り込み' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: OPEN_BUTTON }));
    expect(screen.queryByRole('dialog', { name: '表示・絞り込み' })).not.toBeInTheDocument();
  });
});
