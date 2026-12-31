import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TagSuggestion } from '../../../services/api';
import { TagDataContext } from '../../../contexts/TagDataContext';
import { buildTagMatchIndex } from '../../../utils/tagInbox/similarTags';

vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[];
    itemContent: (i: number, item: unknown) => React.ReactNode;
  }) => data.map((item, i) => <div key={i}>{itemContent(i, item)}</div>)
}));
vi.mock('../../../services/api', () => ({
  api: {
    getInboxTagUsage: vi.fn(),
    registerInboxTags: vi.fn(),
    aliasInboxTags: vi.fn(),
    splitInboxTags: vi.fn(),
    hideInboxTags: vi.fn()
  }
}));

import { api } from '../../../services/api';
import { TagDecisionPanel } from './TagDecisionPanel';

const tag = (id: number, name: string, categoryId: number | null = null): TagSuggestion => ({
  id,
  name,
  categoryId,
  primaryParentTitle: null,
  parentIds: [],
  usageCount: 0,
  aliases: []
});
const TAGS = [tag(1, '猫耳'), tag(2, 'ネコミミ'), tag(3, '制服', 4)];
const item = (name: string) => ({
  name,
  collectedCount: 1204,
  workCount: 312,
  platformIds: [1],
  hidden: false
});
const sample = (n: number) => ({ collectedId: n, title: `例 ${n}`, thumbnailUrl: null });

function setup(names: string[], bulk = false, fixedFooter = false) {
  const onDecided = vi.fn();
  render(
    <TagDataContext.Provider
      value={{
        allTags: TAGS,
        tagCategories: [{ id: 4, name: '衣装', autoSplit: true }],
        isLoaded: true,
        addTagLocal: vi.fn(),
        refresh: vi.fn()
      }}
    >
      <TagDecisionPanel
        items={names.map(item)}
        bulk={bulk}
        fixedFooter={fixedFooter}
        matchIndex={buildTagMatchIndex(TAGS)}
        platformNames={new Map([[1, 'サイト A']])}
        onDecided={onDecided}
        onFailed={vi.fn()}
      />
    </TagDataContext.Provider>
  );
  return onDecided;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getInboxTagUsage).mockResolvedValue({
    workCount: 312,
    samples: [1, 2, 3, 4, 5].map(sample)
  });
  vi.mocked(api.aliasInboxTags).mockResolvedValue({ tagCount: 1, workCount: 312 });
  vi.mocked(api.registerInboxTags).mockResolvedValue({ tagCount: 1, workCount: 312 });
  vi.mocked(api.splitInboxTags).mockResolvedValue({ tagCount: 1, workCount: 312 });
});

describe('TagDecisionPanel', () => {
  it('窓の中では、決定ボタンと付く作品の数をスクロールする本文の外に置く', async () => {
    setup(['学園', '日常'], true, true);
    const note = await screen.findByText('312 件の作品に付きます');
    const body = screen.getByTestId('modal-scroll-body');
    expect(body).toContainElement(screen.getByRole('radio', { name: '出さない' }));
    expect(body).not.toContainElement(note);
    expect(body).not.toContainElement(screen.getByRole('button', { name: '2 件を登録する' }));
  });

  it('まとめたときは、付く作品の数が分かるまで決められない。出さないなら待たない', async () => {
    vi.mocked(api.getInboxTagUsage).mockReturnValue(new Promise(() => {}));
    setup(['学園', '日常'], true);
    expect(screen.getByRole('button', { name: '2 件を登録する' })).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: '出さない' }));
    expect(screen.getByRole('button', { name: '2 件を一覧から外す' })).toBeEnabled();
  });

  it('表記だけ違うタグがあれば、別名のまとめ先に選んだ状態で始まる', async () => {
    const onDecided = setup(['ねこみみ']);
    expect(await screen.findByText('312 件の作品に付きます')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '「ネコミミ」の別名にして次へ' }));
    expect(api.aliasInboxTags).toHaveBeenCalledWith({ names: ['ねこみみ'], tagId: 2 });
    await waitFor(() => expect(onDecided).toHaveBeenCalledWith(['ねこみみ']));
  });

  it('まとめ先は、似ていないタグも名前で探して選べる', async () => {
    setup(['ねこみみ', '猫ミミ'], true);
    await screen.findByText('312 件の作品に付きます');
    await userEvent.click(screen.getByRole('combobox', { name: 'まとめ先の既存タグ' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'タグを検索' }), '猫');
    await userEvent.click(screen.getByRole('option', { name: '猫耳' }));
    await userEvent.click(screen.getByRole('button', { name: '2 件を「猫耳」の別名にする' }));
    expect(api.aliasInboxTags).toHaveBeenCalledWith({ names: ['ねこみみ', '猫ミミ'], tagId: 1 });
  });

  it('親タグを足して登録できる。最初の親が主の親で、押して選び直せる', async () => {
    setup(['学園', '日常'], true);
    await screen.findByText('312 件の作品に付きます');
    const add = async (name: string) => {
      await userEvent.click(screen.getByRole('combobox', { name: '親タグを追加' }));
      await userEvent.click(screen.getByRole('option', { name }));
    };
    await add('猫耳');
    await add('制服');
    // 選んだ親は、もう候補に出ない
    await userEvent.click(screen.getByRole('combobox', { name: '親タグを追加' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['ネコミミ']);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByText('制服'));
    await userEvent.click(screen.getByRole('button', { name: '2 件を登録する' }));
    expect(api.registerInboxTags).toHaveBeenCalledWith({
      names: ['学園', '日常'],
      categoryId: null,
      adult: false,
      parentIds: [1, 3],
      primaryParentId: 3
    });
  });

  it('分ける先と、登録済みか新しく作るかを見せて分ける。数は作る名前も含めて数える', async () => {
    const onDecided = setup(['学園(制服)']);
    await userEvent.click(screen.getByRole('radio', { name: '分ける' }));
    const [base, inner] = within(screen.getByRole('list', { name: '分ける先' })).getAllByRole(
      'listitem'
    );
    expect(base).toHaveTextContent('学園新しく作る');
    expect(inner).toHaveTextContent('制服登録済み');
    await userEvent.click(within(base).getByRole('checkbox', { name: '「学園」を成人向けにする' }));
    await waitFor(() =>
      expect(api.getInboxTagUsage).toHaveBeenLastCalledWith(['学園(制服)', '学園'])
    );
    await screen.findByText('312 件の作品に付きます');
    await userEvent.click(screen.getByRole('button', { name: '「学園」と「制服」に分けて次へ' }));
    expect(api.splitInboxTags).toHaveBeenCalledWith({
      splits: [{ name: '学園(制服)', tagIds: [3], newNames: ['学園'] }],
      newTags: [{ name: '学園', categoryId: null, adult: true }]
    });
    await waitFor(() => expect(onDecided).toHaveBeenCalled());
  });

  it('キャラが登録済みで衣装が新しければ、衣装の分類を選んだ「分ける」から始まる', async () => {
    setup(['猫耳(私服)']);
    expect(screen.getByRole('combobox', { name: '「私服」の分類' })).toHaveTextContent('衣装');
    await screen.findByText('312 件の作品に付きます');
    await userEvent.click(screen.getByRole('button', { name: '「猫耳」と「私服」に分けて次へ' }));
    expect(api.splitInboxTags).toHaveBeenCalledWith({
      splits: [{ name: '猫耳(私服)', tagIds: [1], newNames: ['私服'] }],
      newTags: [{ name: '私服', categoryId: 4, adult: false }]
    });
  });

  it('次から自動で分かれない名前は、理由を出して確定させない', async () => {
    setup(['制服の学園']);
    await userEvent.click(screen.getByRole('radio', { name: '分ける' }));
    expect(screen.getByText(/「キャラA\(制服\)」の形/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '分けられません' })).toBeDisabled();
  });

  it('まとめて分けるときは、分けられないものの数を示し、分けられるものだけを送る', async () => {
    setup(['猫耳(制服)', '猫耳(私服)', '日常'], true);
    await userEvent.click(screen.getByRole('radio', { name: '分ける' }));
    expect(screen.getByText(/^1 件は分けずに一覧へ残します/)).toBeInTheDocument();
    expect(screen.queryByText(/括弧の外から新しく作る/)).not.toBeInTheDocument();
    // 作品名などが混ざりうるので、カテゴリーは人が選ぶまで決めない
    expect(screen.getByRole('button', { name: '分けられません' })).toBeDisabled();
    await userEvent.click(screen.getByRole('combobox', { name: '括弧の中の分類' }));
    await userEvent.click(screen.getByRole('option', { name: '衣装' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '括弧の中を成人向けにする' }));
    await screen.findByText('312 件の作品に付きます');
    await userEvent.click(screen.getByRole('button', { name: '2 件を分ける' }));
    expect(api.splitInboxTags).toHaveBeenCalledWith({
      splits: [
        { name: '猫耳(制服)', tagIds: [1, 3], newNames: [] },
        { name: '猫耳(私服)', tagIds: [1], newNames: ['私服'] }
      ],
      newTags: [{ name: '私服', categoryId: 4, adult: true }]
    });
  });

  it('採録の例を 4 件ずつ送り、最後まで見たら最初へ戻る', async () => {
    setup(['学園']);
    expect(await screen.findByText('例 1')).toBeInTheDocument();
    expect(screen.queryByText('例 5')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ほかの例を見る' }));
    expect(screen.getByText('例 5')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ほかの例を見る' }));
    expect(screen.getByText('例 1')).toBeInTheDocument();
  });
});
