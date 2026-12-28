import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ProcessingInfo } from '../../../../hooks/useProcessingStatus';
import { createMockPurchaseContent } from '../../../../test-utils/mockContent';
import { createMockContentDetail } from '../../../../test-utils/mockContentDetail';
import { DEFAULT_BOX_STYLE } from '../../../../types/dashboard';
import type { ContentSingleWidget } from '../../../../types/dashboard';

// 作品ピッカーのサムネはアップロードキュー Context を読む。Provider を張らずに描くためのモック
vi.mock('../../../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: (): ProcessingInfo | null => null
}));

vi.mock('../../../../services/api', () => ({
  api: { getContents: vi.fn(), getContent: vi.fn() }
}));

import { api } from '../../../../services/api';
import { resetContentDetailCacheForTest } from '../../../../utils/contentDetailCache';
import { widgetSummary } from '../../../../utils/dashboardLayers';
import { ContentSingleFields } from './ContentSingleFields';

const mockGetContents = vi.mocked(api.getContents);
const mockGetContent = vi.mocked(api.getContent);

function makeWidget(over: Partial<ContentSingleWidget> = {}): ContentSingleWidget {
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

function renderFields(over: Partial<ContentSingleWidget> = {}) {
  const onPatch = vi.fn();
  const { unmount } = render(<ContentSingleFields widget={makeWidget(over)} onPatch={onPatch} />);
  return { onPatch, unmount, user: userEvent.setup({ pointerEventsCheck: 0 }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetContentDetailCacheForTest();
  mockGetContents.mockResolvedValue({
    items: [createMockPurchaseContent({ id: 21, title: '選ばれる作品' })],
    page: 1,
    pageSize: 1,
    totalCount: 1,
    totalPages: 1
  });
  mockGetContent.mockResolvedValue(createMockContentDetail({ id: 11, title: '固定中の作品' }));
});

describe('ContentSingleFields: モード', () => {
  it('モードを切り替えると差分だけを返す', async () => {
    const { onPatch, user } = renderFields();

    await user.click(screen.getByRole('radio', { name: /スライドショー/ }));

    expect(onPatch).toHaveBeenCalledWith({ mode: 'slideshow' });
  });

  // dashboardLayers は「要約に出す語は表示モードの選択肢と同じ語」と宣言しているが、語は
  // 両側に別々に書かれている。**要約の語で選択肢を押せる**ことで「語 ↔ 値」の対応を機械で固定する
  it.each(['fixed', 'slideshow'] as const)(
    'モード %s の要約の語で、その選択肢を押せる',
    async (mode) => {
      // 選択済みの選択肢は押しても onChange が起きないので、必ずもう一方から始める
      const { onPatch, user } = renderFields({ mode: mode === 'fixed' ? 'slideshow' : 'fixed' });

      const word = widgetSummary(makeWidget({ mode }));
      await user.click(screen.getByRole('radio', { name: new RegExp(`^${word}`) }));

      expect(onPatch).toHaveBeenCalledWith({ mode });
    }
  );

  it('固定のときはスライドショー用の項目を出さない', () => {
    renderFields({ mode: 'fixed' });

    expect(screen.queryByRole('group', { name: '切り替え間隔' })).not.toBeInTheDocument();
    expect(screen.queryByText('切り替え効果')).not.toBeInTheDocument();
  });

  it('スライドショーのときは件数・順番・間隔・効果を出す', () => {
    renderFields({ mode: 'slideshow' });

    expect(screen.getByRole('group', { name: '候補の件数' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '切り替え間隔' })).toBeInTheDocument();
    expect(screen.getByText('順番')).toBeInTheDocument();
    expect(screen.getByText('切り替え効果')).toBeInTheDocument();
    // 固定表示専用の作品選択は出さない
    expect(screen.queryByRole('button', { name: '作品を選ぶ' })).not.toBeInTheDocument();
  });
});

describe('ContentSingleFields: 固定表示の作品選択', () => {
  it('未選択なら未選択と分かる表示にする', () => {
    renderFields({ mode: 'fixed', contentId: null });

    expect(screen.getByText('まだ選ばれていません')).toBeInTheDocument();
    expect(mockGetContent).not.toHaveBeenCalled();
  });

  it('選択中の作品名を出す', async () => {
    renderFields({ mode: 'fixed', contentId: 11 });

    expect(await screen.findByText('固定中の作品')).toBeInTheDocument();
    expect(mockGetContent).toHaveBeenCalledWith(11);
  });

  it('「作品を選ぶ」でピッカーを開き、選んだ ID を差分で返す', async () => {
    const { onPatch, user } = renderFields({ mode: 'fixed', contentId: null });

    await user.click(screen.getByRole('button', { name: '作品を選ぶ' }));
    await user.click(await screen.findByRole('button', { name: /選ばれる作品/ }));

    expect(onPatch).toHaveBeenCalledWith({ contentId: 21 });
    // 選んだらダイアログは閉じる（開くボタン自体は設定欄に残る）
    await waitFor(() =>
      expect(screen.queryByTestId('unified-modal-content')).not.toBeInTheDocument()
    );
  });
});

describe('ContentSingleFields: 共通の見た目設定', () => {
  it('画像の収め方はどちらのモードでも出す', () => {
    const { unmount } = renderFields({ mode: 'fixed' });
    expect(screen.getByText('画像の収め方')).toBeInTheDocument();
    unmount();

    renderFields({ mode: 'slideshow' });
    expect(screen.getByText('画像の収め方')).toBeInTheDocument();
  });

  it('収め方を変えると差分だけを返す', async () => {
    const { onPatch, user } = renderFields({ fit: 'cover' });

    await user.click(screen.getByRole('radio', { name: /全体表示/ }));

    expect(onPatch).toHaveBeenCalledWith({ fit: 'contain' });
  });

  it('タイトル表示を切り替えると差分だけを返す', async () => {
    const { onPatch, user } = renderFields({ showTitle: false });

    await user.click(screen.getByRole('switch', { name: 'タイトルを表示' }));

    expect(onPatch).toHaveBeenCalledWith({ showTitle: true });
  });
});
