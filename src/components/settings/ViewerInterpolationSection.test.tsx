import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerInterpolationSection } from './ViewerInterpolationSection';
import { TagDataProvider } from '../../contexts/TagDataProvider';
import type { ViewerImageCommonSettings } from '../../types/viewer';

vi.mock('../../services/api', () => ({
  api: {
    getAllTags: vi.fn(),
    getTagCategories: vi.fn()
  }
}));

import { api } from '../../services/api';

const TAGS = [
  {
    id: 5,
    name: 'ドット絵',
    categoryId: 1,
    primaryParentTitle: 'ジャンル',
    parentIds: [],
    usageCount: 3,
    aliases: []
  },
  {
    id: 6,
    name: '写真',
    categoryId: 1,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 10,
    aliases: []
  },
  {
    id: 7,
    name: '線画',
    categoryId: 1,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 1,
    aliases: []
  }
];

const THREE_RULES: ViewerImageCommonSettings = {
  interpolation: 'auto',
  fitUpscale: false,
  interpolationRules: [
    { tagId: 5, tagTitle: 'ドット絵 (ジャンル)', interpolation: 'pixelated' },
    { tagId: 6, tagTitle: '写真', interpolation: 'auto' },
    { tagId: 7, tagTitle: '線画', interpolation: 'pixelated' }
  ]
};

async function setup(value: ViewerImageCommonSettings) {
  const onChange = vi.fn();
  // TagDataProvider の初回フェッチが解決するまで待つ（act 警告を出さない）
  await act(async () => {
    render(
      <TagDataProvider>
        <ViewerInterpolationSection value={value} onChange={onChange} />
      </TagDataProvider>
    );
  });
  return { onChange, user: userEvent.setup() };
}

describe('ViewerInterpolationSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getAllTags).mockResolvedValue(TAGS);
    vi.mocked(api.getTagCategories).mockResolvedValue([
      { id: 1, name: 'ジャンル', autoSplit: false }
    ]);
  });

  it('全体の補間ラジオと注記を表示する', async () => {
    await setup({ interpolation: 'pixelated', interpolationRules: [], fitUpscale: false });
    expect(screen.getByText('拡大時の補間')).toBeInTheDocument();
    expect(screen.getByText('縮小して表示している間は常に滑らかになります。')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^なしドットをそのまま拡大/ })).toBeChecked();
  });

  it('全体の補間を変えるとルールを保ったまま onChange に渡る', async () => {
    const { onChange, user } = await setup(THREE_RULES);
    await user.click(screen.getByRole('radio', { name: /^なしドットをそのまま拡大/ }));
    expect(onChange).toHaveBeenCalledWith({
      interpolation: 'pixelated',
      fitUpscale: false,
      interpolationRules: THREE_RULES.interpolationRules
    });
  });

  it('ルールが0件のときは空状態の説明を出す', async () => {
    await setup({ interpolation: 'auto', interpolationRules: [], fitUpscale: false });
    expect(screen.getByText(/ルールはまだありません/)).toBeInTheDocument();
  });

  it('ルールのタグ名は、保存した名前でなくタグマスタの今の名前で出す', async () => {
    await setup(THREE_RULES);
    expect(await screen.findByText('ドット絵')).toBeInTheDocument();
  });

  it('↑ で1つ上と入れ替えた配列が onChange に渡る', async () => {
    const { onChange, user } = await setup(THREE_RULES);
    // 2件目（写真）の「上に移動」
    await user.click(screen.getAllByRole('button', { name: '上に移動' })[1]);
    expect(onChange).toHaveBeenCalledWith({
      interpolation: 'auto',
      fitUpscale: false,
      interpolationRules: [
        { tagId: 6, tagTitle: '写真', interpolation: 'auto' },
        { tagId: 5, tagTitle: 'ドット絵 (ジャンル)', interpolation: 'pixelated' },
        { tagId: 7, tagTitle: '線画', interpolation: 'pixelated' }
      ]
    });
  });

  it('↓ で1つ下と入れ替えた配列が onChange に渡る', async () => {
    const { onChange, user } = await setup(THREE_RULES);
    await user.click(screen.getAllByRole('button', { name: '下に移動' })[0]);
    expect(onChange).toHaveBeenCalledWith({
      interpolation: 'auto',
      fitUpscale: false,
      interpolationRules: [
        { tagId: 6, tagTitle: '写真', interpolation: 'auto' },
        { tagId: 5, tagTitle: 'ドット絵 (ジャンル)', interpolation: 'pixelated' },
        { tagId: 7, tagTitle: '線画', interpolation: 'pixelated' }
      ]
    });
  });

  it('削除すると該当行だけ減った配列が onChange に渡る', async () => {
    const { onChange, user } = await setup(THREE_RULES);
    await user.click(screen.getAllByRole('button', { name: '削除' })[1]);
    const next = onChange.mock.calls[0][0] as ViewerImageCommonSettings;
    expect(next.interpolationRules).toHaveLength(2);
    expect(next.interpolationRules.map((r) => r.tagId)).toEqual([5, 7]);
  });

  it('行の補間を変えるとその行だけ差し替わった配列が onChange に渡る', async () => {
    const { onChange, user } = await setup(THREE_RULES);
    // 行の中のラジオは aria-label が完全一致（全体設定のラジオは説明文が付くので当たらない）
    await user.click(screen.getAllByRole('radio', { name: '滑らか' })[0]);
    const next = onChange.mock.calls[0][0] as ViewerImageCommonSettings;
    expect(next.interpolationRules[0]).toEqual({
      tagId: 5,
      tagTitle: 'ドット絵 (ジャンル)',
      interpolation: 'auto'
    });
    expect(next.interpolationRules[1]).toEqual(THREE_RULES.interpolationRules[1]);
  });

  it('「ルールを追加」で開いたダイアログでは既存ルールのタグが選べない', async () => {
    const { user } = await setup(THREE_RULES);
    await user.click(screen.getByRole('button', { name: 'ルールを追加' }));
    expect(await screen.findByRole('heading', { name: '補間ルールを追加' })).toBeInTheDocument();
    // ダイアログ内のタグ候補（既存ルールの 3 件すべてが disabled）
    expect(screen.getByRole('button', { name: 'ドット絵' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '写真' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '線画' })).toBeDisabled();
  });

  it('ダイアログで追加したルールは末尾に足される', async () => {
    const { onChange, user } = await setup({
      interpolation: 'auto',
      fitUpscale: false,
      interpolationRules: [{ tagId: 5, tagTitle: 'ドット絵 (ジャンル)', interpolation: 'auto' }]
    });
    await user.click(screen.getByRole('button', { name: 'ルールを追加' }));
    await user.click(await screen.findByRole('button', { name: '写真' }));
    await user.click(screen.getByRole('button', { name: '追加' }));
    expect(onChange).toHaveBeenCalledWith({
      interpolation: 'auto',
      fitUpscale: false,
      interpolationRules: [
        { tagId: 5, tagTitle: 'ドット絵 (ジャンル)', interpolation: 'auto' },
        { tagId: 6, tagTitle: '写真', interpolation: 'pixelated' }
      ]
    });
  });
});
