import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { TagDataContext, type TagDataContextValue } from '../contexts/TagDataContext';
import type { TagSuggestion } from '../services/api';

vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[];
    itemContent: (i: number, item: unknown) => React.ReactNode;
  }) => data.map((item, i) => <div key={i}>{itemContent(i, item)}</div>)
}));
vi.mock('../services/api', () => ({
  api: {
    getInboxTags: vi.fn(),
    getInboxTagUsage: vi.fn(),
    registerInboxTags: vi.fn(),
    aliasInboxTags: vi.fn(),
    hideInboxTags: vi.fn()
  }
}));

import { api } from '../services/api';
import InboxTagsPage from './InboxTagsPage';

const item = (name: string, hidden = false) => ({
  name,
  collectedCount: 2,
  workCount: 1,
  platformIds: [1],
  hidden
});
const A = item('制服');
const B = item('学園');
const C = item('日常');
const HIDDEN = item('新着', true);
const refreshTags = vi.fn();
const mockList = vi.mocked(api.getInboxTags);

let search = '';
function LocationProbe() {
  const location = useLocation();
  return <output data-testid='search'>{decodeURIComponent(location.search)}</output>;
}

function setup({
  narrow = false,
  tagData = {}
}: { narrow?: boolean; tagData?: Partial<TagDataContextValue> } = {}) {
  vi.stubGlobal(
    'matchMedia',
    vi
      .fn()
      .mockReturnValue({ matches: narrow, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  );
  const page = (tagData: Partial<TagDataContextValue>) => (
    <MemoryRouter initialEntries={[`/inbox/tags${search}`]}>
      <TagDataContext.Provider
        value={{
          allTags: [],
          tagCategories: [],
          isLoaded: true,
          addTagLocal: vi.fn(),
          refresh: refreshTags,
          ...tagData
        }}
      >
        <InboxTagsPage />
        <LocationProbe />
      </TagDataContext.Provider>
    </MemoryRouter>
  );
  const { rerender } = render(page(tagData));
  return (next: Partial<TagDataContextValue>) => rerender(page(next));
}
const button = (name: string) => screen.getByRole('button', { name });
const heading = (name: string) => screen.findByRole('heading', { name });

beforeEach(() => {
  vi.clearAllMocks();
  search = '';
  mockList.mockResolvedValue({ items: [A, B, C, HIDDEN] });
  vi.mocked(api.getInboxTagUsage).mockResolvedValue({ workCount: 2, samples: [] });
  vi.mocked(api.registerInboxTags).mockResolvedValue({ tagCount: 1, workCount: 1 });
  vi.mocked(api.hideInboxTags).mockResolvedValue(undefined);
  refreshTags.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('InboxTagsPage（PC）', () => {
  it('決めたら次のタグへ移り、一覧とタグのマスタを取り直す', async () => {
    setup();
    await userEvent.click(await screen.findByRole('option', { name: /学園/ }));
    mockList.mockResolvedValue({ items: [A, C, HIDDEN] });
    await userEvent.click(button('登録して次へ'));
    expect(await heading('日常')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('option', { name: /学園/ })).not.toBeInTheDocument()
    );
    expect(refreshTags).toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: '未登録 2' })).toBeInTheDocument();
  });

  it('一覧より後にタグのマスタが届いても、分けられるタグは「分ける」から始まる', async () => {
    mockList.mockResolvedValue({ items: [item('キャラA(私服)')] });
    const update = setup({ tagData: { isLoaded: false } });
    await heading('キャラA(私服)');
    const chara = { id: 1, name: 'キャラA', categoryId: null, aliases: [] as string[] };
    update({
      allTags: [chara as unknown as TagSuggestion],
      tagCategories: [{ id: 4, name: '衣装', autoSplit: true }]
    });
    expect(screen.getByRole('radio', { name: '分ける' })).toBeChecked();
  });

  it('先に登録されていて断られたら、理由を出して一覧を今の姿にする', async () => {
    vi.mocked(api.registerInboxTags).mockRejectedValue(
      new Error('「制服」は、すでに登録されています')
    );
    setup();
    await heading('制服');
    mockList.mockResolvedValue({ items: [B, C] });
    await userEvent.click(button('登録して次へ'));
    expect(await screen.findByText('「制服」は、すでに登録されています')).toBeInTheDocument();
    expect(await heading('学園')).toBeInTheDocument();
  });

  it('選択モードでまとめて「出さない」にし、終わったら選択を抜ける', async () => {
    setup();
    await heading('制服');
    await userEvent.click(button('選択'));
    expect(screen.getByText(/一覧から選んでください/)).toBeInTheDocument();
    await userEvent.click(button('すべて選択'));
    await userEvent.click(screen.getByRole('radio', { name: '出さない' }));
    await userEvent.click(button('3 件を一覧から外す'));
    expect(api.hideInboxTags).toHaveBeenCalledWith({
      names: ['制服', '学園', '日常'],
      hidden: true
    });
    await waitFor(() => expect(screen.queryByText('3 件選択中')).not.toBeInTheDocument());
  });

  it('括弧つきの名前だけに絞り、リセットで戻せる', async () => {
    mockList.mockResolvedValue({ items: [A, item('キャラA(制服)')] });
    setup();
    await heading('制服');
    await userEvent.click(button('絞り込み'));
    await userEvent.click(screen.getByRole('radio', { name: '括弧つきだけ' }));
    await userEvent.click(button('1 件を表示'));
    expect(screen.queryByRole('option', { name: /^制服/ })).not.toBeInTheDocument();
    await userEvent.click(button('絞り込み（1件適用中）'));
    await userEvent.click(button('リセット'));
    expect(button('2 件を表示')).toBeInTheDocument();
  });

  it('「出さない」の一覧から戻せる', async () => {
    setup();
    await heading('制服');
    await userEvent.click(screen.getByRole('radio', { name: '出さない 1' }));
    expect(screen.queryByText('学園')).not.toBeInTheDocument();
    await userEvent.click(button('一覧に戻す'));
    expect(api.hideInboxTags).toHaveBeenCalledWith({ names: ['新着'], hidden: false });
  });

  it('全部決めたら、空の状態から「出さない」の一覧へ行ける', async () => {
    mockList.mockResolvedValue({ items: [HIDDEN] });
    setup();
    expect(await screen.findByText('未登録のタグはありません')).toBeInTheDocument();
    await userEvent.click(button('出さないにした 1 件を見る'));
    expect(screen.getByText('新着')).toBeInTheDocument();
  });
});

describe('InboxTagsPage（SP）', () => {
  it('行を押すと全画面の詳細を開き、決めたら次のタグの詳細へ移る', async () => {
    setup({ narrow: true });
    await userEvent.click(await screen.findByRole('option', { name: /制服/ }));
    expect(screen.getByRole('region', { name: 'タグの詳細' })).toBeInTheDocument();
    mockList.mockResolvedValue({ items: [B, C] });
    await userEvent.click(button('登録して次へ'));
    expect(await heading('学園')).toBeInTheDocument();
    expect(screen.getByTestId('search')).toHaveTextContent('?tag=学園');
  });

  it('最後の 1 つを決めたら、詳細を閉じて空の状態になる', async () => {
    search = '?tag=制服';
    mockList.mockResolvedValue({ items: [A] });
    setup({ narrow: true });
    await heading('制服');
    mockList.mockResolvedValue({ items: [] });
    await userEvent.click(button('登録して次へ'));
    expect(await screen.findByText('未登録のタグはありません')).toBeInTheDocument();
    expect(screen.getByTestId('search')).toBeEmptyDOMElement();
  });

  it('選択モードでは「決める」で窓を開いてまとめて決める', async () => {
    setup({ narrow: true });
    await screen.findByRole('option', { name: /制服/ });
    await userEvent.click(button('選択'));
    expect(button('決める')).toBeDisabled();
    await userEvent.click(screen.getByRole('option', { name: /制服/ }));
    await userEvent.click(screen.getByRole('option', { name: /日常/ }));
    await userEvent.click(button('決める'));
    expect(await screen.findByText('2 件の作品に付きます')).toBeInTheDocument();
    await userEvent.click(button('2 件を登録する'));
    expect(api.registerInboxTags).toHaveBeenCalledWith({
      names: ['制服', '日常'],
      categoryId: null,
      adult: false,
      parentIds: [],
      primaryParentId: null
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
