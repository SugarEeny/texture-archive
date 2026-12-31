import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[];
    itemContent: (i: number, item: unknown) => React.ReactNode;
  }) => data.map((item, i) => <div key={i}>{itemContent(i, item)}</div>)
}));
vi.mock('../../../../services/api', () => ({
  api: {
    getSameCreators: vi.fn(),
    separateCreators: vi.fn(),
    previewEntityMerge: vi.fn(),
    applyEntityMerge: vi.fn()
  }
}));

import { api } from '../../../../services/api';
import type {
  SameCreatorDto,
  SameCreatorGroupDto,
  SeparatePairDto
} from '../../../../services/api/inboxSameCreatorsApi';
import { useSameCreators } from '../../../../hooks/inbox/creators/useSameCreators';
import { SameCreatorsSection } from './SameCreatorsSection';

const mockApi = vi.mocked(api);
const person = (id: number, name: string, over: Partial<SameCreatorDto> = {}): SameCreatorDto => ({
  id,
  name,
  distinguishingText: null,
  iconPath: null,
  usageCount: 0,
  accounts: [],
  ...over
});
const PAIR: SameCreatorGroupDto = {
  reasons: [{ basis: 'site', fromPlatform: '支援サイト', toPlatform: '投稿サイト' }],
  creators: [
    person(2, 'みずたま', {
      usageCount: 42,
      accounts: [{ platformName: '投稿サイト', externalId: '100', evidence: true }]
    }),
    person(1, '水玉ぱれっと', { usageCount: 8 })
  ]
};
const TRIO: SameCreatorGroupDto = {
  reasons: [{ basis: 'link' }],
  creators: [person(3, '夜凪アトリエ'), person(4, 'よなぎ'), person(5, 'yonagi_log')]
};
const serve = (groups: SameCreatorGroupDto[], separated: SeparatePairDto[] = []) =>
  mockApi.getSameCreators.mockResolvedValue({ groups, separated });

const onMerged = vi.fn();
function Harness() {
  return <SameCreatorsSection same={useSameCreators()} onMerged={onMerged} />;
}
async function openDrawer() {
  render(<Harness />);
  await userEvent.click(await screen.findByRole('button', { name: '確かめる' }));
}
const card = (name: string) => within(screen.getByRole('group', { name }));

beforeEach(() => {
  vi.clearAllMocks();
  mockApi.separateCreators.mockResolvedValue(undefined);
});

describe('SameCreatorsSection', () => {
  it('組が無く、「別の人」にした組も無ければ何も出さない', async () => {
    serve([]);
    const { container } = render(<Harness />);
    await waitFor(() => expect(mockApi.getSameCreators).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('組の数を帯に出し、開くと理由・件数・アカウントを並べる', async () => {
    serve([PAIR, TRIO]);
    render(<Harness />);
    expect(await screen.findByText('同じ人かもしれない組が 2 組')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '確かめる' }));

    const pair = card('みずたま・水玉ぱれっと');
    expect(
      pair.getByText('支援サイト のプロフィールが、投稿サイト のアカウントを本人としています')
    ).toBeInTheDocument();
    expect(pair.getByText('作品 42 件')).toBeInTheDocument();
    expect(pair.getByText('投稿サイト 100')).toBeInTheDocument();
    expect(
      card('夜凪アトリエ・よなぎ・yonagi_log').getByText('互いのプロフィールにリンクがあります')
    ).toBeInTheDocument();
  });

  it('「別の人」にすると、組が消える', async () => {
    serve([PAIR, TRIO]);
    await openDrawer();
    serve(
      [TRIO],
      [
        [
          { id: 1, name: '水玉ぱれっと', distinguishingText: null },
          { id: 2, name: 'みずたま', distinguishingText: null }
        ]
      ]
    );
    await userEvent.click(card('みずたま・水玉ぱれっと').getByRole('button', { name: '別の人' }));

    expect(mockApi.separateCreators).toHaveBeenCalledWith({ creatorIds: [2, 1], separate: true });
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'みずたま・水玉ぱれっと' })).toBeNull()
    );
  });

  it('3 人以上の組は、全員を別の人にする', async () => {
    serve([TRIO]);
    await openDrawer();
    await userEvent.click(screen.getByRole('button', { name: '全員別の人' }));
    expect(mockApi.separateCreators).toHaveBeenCalledWith({
      creatorIds: [3, 4, 5],
      separate: true
    });
  });

  it('失敗したら理由を出し、組は残す', async () => {
    serve([PAIR]);
    mockApi.separateCreators.mockRejectedValue(new Error('権限がありません'));
    await openDrawer();
    await userEvent.click(screen.getByRole('button', { name: '別の人' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('権限がありません');
    expect(screen.getByRole('group', { name: 'みずたま・水玉ぱれっと' })).toBeInTheDocument();
  });

  it('組が残っていなくても、「別の人」にした組を開いて戻せる', async () => {
    const pair: SeparatePairDto = [
      { id: 1, name: '水玉ぱれっと', distinguishingText: null },
      { id: 2, name: 'みずたま', distinguishingText: null }
    ];
    serve([], [pair]);
    render(<Harness />);
    await userEvent.click(await screen.findByRole('button', { name: '「別の人」にした組 1' }));
    await userEvent.click(
      screen.getByRole('button', { name: '水玉ぱれっと と みずたま を案内に戻す' })
    );
    expect(mockApi.separateCreators).toHaveBeenCalledWith({ creatorIds: [1, 2], separate: false });
  });

  it('統合は、件数の少ない人を多い人へまとめる形で開き、終わったら知らせる', async () => {
    const side = { id: 0, name: '', distinguishingText: null };
    const preview = {
      from: side,
      to: side,
      finalName: 'みずたま',
      newAliases: [],
      counts: { contents: 8, favorites: 0, links: 0, plans: 0, aliases: 0 }
    };
    mockApi.previewEntityMerge.mockResolvedValue(preview);
    mockApi.applyEntityMerge.mockResolvedValue(preview);
    serve([PAIR]);
    await openDrawer();
    await userEvent.click(screen.getByRole('button', { name: '統合する' }));

    const dialog = within(await screen.findByRole('alertdialog'));
    serve([]);
    await userEvent.click(dialog.getByRole('button', { name: '件数を確認' }));
    await userEvent.click(dialog.getByRole('button', { name: '統合する' }));
    expect(mockApi.applyEntityMerge).toHaveBeenCalledWith('creator', {
      fromId: 1,
      toId: 2,
      keepName: 'to'
    });
    await waitFor(() => expect(onMerged).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('残っている組はありません')).toBeInTheDocument();
  });
});
