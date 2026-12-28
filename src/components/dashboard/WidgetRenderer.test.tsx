import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DEFAULT_BOX_STYLE } from '../../types/dashboard';
import type { DashboardWidget } from '../../types/dashboard';

vi.mock('../../services/api', () => ({
  api: { getContents: vi.fn(), getContent: vi.fn() }
}));

import { api } from '../../services/api';
import { resetWidgetContentsForTest } from '../../hooks/useWidgetContents';
import { resetContentDetailCacheForTest } from '../../utils/contentDetailCache';
import { WidgetRenderer } from './WidgetRenderer';

/**
 * ここで守りたいのは**配線**だけ（各ウィジェットの中身は個別のテストが見る）。
 *
 * isEditing を渡し忘れると「設定パネルの…」という編集者向けの文言が、
 * 公開した盤を開いた閲覧者へ出てしまう。型は省略可なので握り潰され、
 * 実際に一度そうなっていた。種別を足したときに同じ穴が空かないよう表で回す。
 */

const LAYOUT = { x: 0, y: 0, w: 6, h: 4 };

/** 未設定の状態にした各種別。この状態でだけ案内の出し分けが起きる */
const UNSET_WIDGET: Record<string, DashboardWidget> = {
  text: {
    id: 'w-text',
    type: 'text',
    layout: LAYOUT,
    style: DEFAULT_BOX_STYLE,
    text: '',
    size: 'md',
    align: 'left',
    weight: 'normal'
  },
  link: {
    id: 'w-link',
    type: 'link',
    layout: LAYOUT,
    style: DEFAULT_BOX_STYLE,
    items: []
  },
  'content-single': {
    id: 'w-single',
    type: 'content-single',
    layout: LAYOUT,
    style: DEFAULT_BOX_STYLE,
    mode: 'fixed',
    contentId: null,
    query: '',
    limit: 20,
    order: 'sequential',
    intervalSec: 10,
    transition: 'fade',
    fit: 'cover',
    showTitle: false
  }
};

/** 未設定のときに編集者だけへ出す案内 */
const GUIDANCE: Record<string, RegExp> = {
  text: /テキストを入力してください/,
  link: /リンクを追加してください/,
  'content-single': /作品を選んでください/
};

function renderWidget(widget: DashboardWidget, isEditing: boolean) {
  return render(
    <MemoryRouter>
      <WidgetRenderer widget={widget} isEditing={isEditing} />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetWidgetContentsForTest();
  resetContentDetailCacheForTest();
});

describe('WidgetRenderer: 未設定の案内の出し分け', () => {
  it.each(Object.keys(UNSET_WIDGET))('%s は編集中だけ案内を出す', (type) => {
    const { unmount } = renderWidget(UNSET_WIDGET[type], true);
    expect(screen.getByText(GUIDANCE[type])).toBeInTheDocument();
    unmount();

    renderWidget(UNSET_WIDGET[type], false);
    expect(screen.queryByText(GUIDANCE[type])).not.toBeInTheDocument();
  });

  it('isEditing を省略したら閲覧中として扱う', () => {
    render(
      <MemoryRouter>
        <WidgetRenderer widget={UNSET_WIDGET.text} />
      </MemoryRouter>
    );
    expect(screen.queryByText(GUIDANCE.text)).not.toBeInTheDocument();
  });
});

describe('WidgetRenderer: 結果としての空は隠さない', () => {
  // 「作品がありません」は未設定ではなく**見ている人の文脈での0件**。
  // 閲覧者にも意味がある情報なので isEditing で隠してはいけない
  it('作品リストの0件は閲覧中も出す', async () => {
    vi.mocked(api.getContents).mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 0,
      totalCount: 0,
      totalPages: 1
    });

    renderWidget(
      {
        id: 'w-list',
        type: 'content-list',
        layout: LAYOUT,
        style: DEFAULT_BOX_STYLE,
        query: '',
        limit: 20,
        display: 'card',
        showTitle: true,
        showBadge: true
      },
      false
    );

    expect(await screen.findByText('作品がありません')).toBeInTheDocument();
  });
});
