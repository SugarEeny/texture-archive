import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TagSection } from './TagSection';
import type { StatsTagUsage, StatsTags } from '../../../services/api';

const HOUR = 3_600_000;

type TagData = Pick<StatsTags, 'tags' | 'totalTags' | 'untagged'>;

function usage(
  id: number,
  title: string,
  contents: number,
  overrides: Partial<StatsTagUsage> = {}
): StatsTagUsage {
  return { id, title, contents, activeMs: 0, sessions: 0, ...overrides };
}

function tagData(overrides: Partial<TagData> = {}): TagData {
  return { tags: [], totalTags: 0, untagged: { contents: 0 }, ...overrides };
}

const TAGS = tagData({
  tags: [
    usage(3, '日常', 10, { activeMs: 2 * HOUR }),
    usage(5, 'SF', 5, { activeMs: 30 * 60_000 })
  ],
  totalTags: 2,
  untagged: { contents: 12 }
});

function renderSection(props: Parameters<typeof TagSection>[0]) {
  return render(
    <MemoryRouter>
      <TagSection {...props} />
    </MemoryRouter>
  );
}

const rows = () => screen.getAllByTestId('tag-row');

describe('TagSection（取得状態）', () => {
  it('権限が無い節は静かに消す', () => {
    const { container } = renderSection({ tags: TAGS, forbidden: true });

    expect(container).toBeEmptyDOMElement();
  });

  it('読み込み中はプレースホルダーを出す', () => {
    renderSection({ tags: null, isLoading: true });

    expect(screen.getByTestId('section-skeleton')).toHaveAttribute('aria-hidden', 'true');
  });

  it('取得できなかったときは何も描かない', () => {
    const { container } = renderSection({ tags: null });

    expect(container).toBeEmptyDOMElement();
  });

  it('失敗時は日本語のメッセージを出す', () => {
    renderSection({ tags: null, error: 'タグ統計の取得に失敗しました' });

    expect(screen.getByText('タグ統計の取得に失敗しました')).toBeInTheDocument();
  });

  /** タグも作品も無い蔵書で「0件」のタイルだけを置かない */
  it('タグも未設定の作品も無ければ節ごと消す', () => {
    const { container } = renderSection({ tags: tagData() });

    expect(container).toBeEmptyDOMElement();
  });
});

describe('TagSection（利用数ランキング）', () => {
  it('タグ名・作品数・閲覧時間を並べる', () => {
    renderSection({ tags: TAGS });

    expect(screen.getByRole('region', { name: 'タグ' })).toBeInTheDocument();
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('日常');
    expect(rows()[0].textContent).toContain('10件');
    expect(rows()[0].textContent).toContain('2時間');
    expect(rows()[1].textContent).toContain('30分');
  });

  /** 並び順はサーバーが決めている（利用数 → 閲覧時間 → id）。ここで並べ直すと limit の意味が変わる */
  it('サーバーの並び順のまま出す', () => {
    renderSection({
      tags: tagData({ tags: [usage(5, 'SF', 5), usage(3, '日常', 10)], totalTags: 2 })
    });

    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining('SF'),
      expect.stringContaining('日常')
    ]);
  });

  it('タグ行はそのタグの作品一覧へリンクする', () => {
    renderSection({ tags: TAGS });

    expect(screen.getByRole('link', { name: '日常' })).toHaveAttribute('href', '/contents?tag=3');
  });

  /** 分母を全作品にすると上位が団子のときに差が見えない（MoneyShareList と同じ流儀） */
  it('バーの分母は一覧内の最大にする', () => {
    renderSection({ tags: TAGS });

    const bars = screen.getAllByTestId('tag-bar-fill');
    expect(bars[0]).toHaveStyle({ width: '100%' });
    expect(bars[1]).toHaveStyle({ width: '50%' });
  });

  it('切り出した件数と総種類数を添える', () => {
    renderSection({ tags: tagData({ tags: [usage(3, '日常', 10)], totalTags: 120 }) });

    expect(screen.getByText('全120種類')).toBeInTheDocument();
  });

  it('タグが1つも無ければバーを出さずその旨を伝える', () => {
    renderSection({ tags: tagData({ untagged: { contents: 12 } }) });

    expect(screen.getByText('使われているタグがありません')).toBeInTheDocument();
    expect(screen.queryAllByTestId('tag-bar-fill')).toHaveLength(0);
  });
});

describe('TagSection（タグ未設定）', () => {
  it('タグが付いていない作品数を出す', () => {
    renderSection({ tags: TAGS });

    expect(screen.getByText('タグが付いていない作品')).toBeInTheDocument();
    expect(screen.getByText('12件')).toBeInTheDocument();
  });

  /**
   * `notag` フィルタは「指定タグを含まない」であって「タグ0件」ではない。
   * 母集団が違うリンクを張ると、統計の数字と一覧の件数が食い違う
   * （理由は `utils/statsDrilldown.ts` の JSDoc）。
   */
  it('タグ未設定にはリンクを張らない', () => {
    renderSection({ tags: TAGS });

    expect(screen.getByText('タグが付いていない作品').closest('a')).toBeNull();
    expect(screen.queryAllByRole('link').map((link) => link.textContent)).toEqual(['日常', 'SF']);
  });

  it('未設定が0件ならタイルを出さない', () => {
    renderSection({ tags: tagData({ tags: [usage(3, '日常', 10)], totalTags: 1 }) });

    expect(screen.queryByText('タグが付いていない作品')).not.toBeInTheDocument();
  });
});

describe('TagSection（体裁）', () => {
  it('数値列は固定幅の等幅数字にする', () => {
    renderSection({ tags: TAGS });

    const value = screen.getByText('10件');
    expect(value.className).toContain('tabular-nums');
    expect(value.className).toMatch(/\bw-/);
  });

  it('タグ名は省略表示にする', () => {
    renderSection({ tags: TAGS });

    const title = screen.getByRole('link', { name: '日常' });
    expect(title.className).toContain('truncate');
    expect(title.className).toContain('min-w-0');
    expect(title.className).toContain('flex-1');
  });
});

describe('TagSection（実運用規模）', () => {
  it('タグが多いときは上位だけ出して残りは件数で示す', () => {
    // 実機では 29 種類が全部並んで画面が埋まった。実運用では数百種類になり得る
    const many = {
      tags: Array.from({ length: 60 }, (_, i) => ({
        id: i + 1,
        title: `タグ ${i}`,
        contents: 100 - i,
        activeMs: 0,
        sessions: 0
      })),
      totalTags: 60,
      untagged: { contents: 0 }
    };

    render(
      <MemoryRouter>
        <TagSection tags={many} />
      </MemoryRouter>
    );

    expect(screen.getAllByTestId('tag-row').length).toBeLessThanOrEqual(20);
    expect(screen.getByText(/ほか 40種類/)).toBeInTheDocument();
  });
});
