import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContentTypeSection } from './ContentTypeSection';
import type { StatsContentTypeBreakdown, StatsLibrary } from '../../../services/api';

const GB = 1024 ** 3;
const HOUR = 3_600_000;

function breakdown(
  id: string,
  name: string,
  overrides: Partial<StatsContentTypeBreakdown> = {}
): StatsContentTypeBreakdown {
  return { id, name, count: 0, bytes: 0, pages: 0, durationMs: 0, chars: 0, ...overrides };
}

/** totals はサーバーが別に返すが、テストでは内訳の合算で足りる */
function library(
  contentTypes: StatsContentTypeBreakdown[]
): Pick<StatsLibrary, 'contentTypes' | 'totals'> {
  const sum = (pick: (t: StatsContentTypeBreakdown) => number) =>
    contentTypes.reduce((acc, t) => acc + pick(t), 0);
  return {
    contentTypes,
    totals: {
      count: sum((t) => t.count),
      bytes: sum((t) => t.bytes),
      pages: sum((t) => t.pages),
      durationMs: sum((t) => t.durationMs),
      chars: sum((t) => t.chars)
    }
  };
}

const MANGA_AND_VIDEO = library([
  breakdown('manga', '漫画', { count: 30, bytes: 3 * GB, durationMs: HOUR }),
  breakdown('video', '動画', { count: 10, bytes: GB, durationMs: 3 * HOUR })
]);

const legendRows = () => screen.getAllByTestId('content-type-legend');

describe('ContentTypeSection', () => {
  it('権限が無い節は静かに消す', () => {
    const { container } = render(<ContentTypeSection library={MANGA_AND_VIDEO} forbidden />);

    expect(container).toBeEmptyDOMElement();
  });

  it('読み込み中はプレースホルダーを出す', () => {
    render(<ContentTypeSection library={null} isLoading />);

    expect(screen.getByTestId('section-skeleton')).toHaveAttribute('aria-hidden', 'true');
  });

  it('取得できなかったときは何も描かない', () => {
    const { container } = render(<ContentTypeSection library={null} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('既定は作品数で内訳を出す', () => {
    render(<ContentTypeSection library={MANGA_AND_VIDEO} />);

    expect(legendRows().map((row) => row.textContent)).toEqual([
      expect.stringContaining('漫画'),
      expect.stringContaining('動画')
    ]);
    expect(screen.getByText('30件')).toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
  });

  it('積み上げバーのセグメント幅を割合に合わせる', () => {
    render(<ContentTypeSection library={MANGA_AND_VIDEO} />);

    const segments = screen.getAllByTestId('content-type-bar-segment');
    expect(segments.map((s) => s.dataset.typeId)).toEqual(['manga', 'video']);
    expect(segments[0]).toHaveStyle({ width: '75%' });
    expect(segments[1]).toHaveStyle({ width: '25%' });
  });

  /** 色は statsLabels の表が唯一の出どころ（凡例のドットとバーで同じクラスを使う） */
  it('種別の色を statsLabels から取る', () => {
    render(<ContentTypeSection library={MANGA_AND_VIDEO} />);

    expect(screen.getAllByTestId('content-type-bar-segment')[0].className).toContain('bg-sky-500');
    expect(legendRows()[0].querySelector('[data-testid="content-type-dot"]')?.className).toContain(
      'bg-sky-500'
    );
  });

  it('容量へ切り替えるとバイト表記になる', async () => {
    const user = userEvent.setup();
    render(<ContentTypeSection library={MANGA_AND_VIDEO} />);

    await user.click(screen.getByRole('button', { name: '容量' }));

    expect(screen.getByText('3.00 GB')).toBeInTheDocument();
    expect(screen.queryByText('30件')).not.toBeInTheDocument();
  });

  it('閲覧時間へ切り替えると時間表記になり並び順も入れ替わる', async () => {
    const user = userEvent.setup();
    render(<ContentTypeSection library={MANGA_AND_VIDEO} />);

    await user.click(screen.getByRole('button', { name: '閲覧時間' }));

    expect(screen.getByText('3時間')).toBeInTheDocument();
    expect(legendRows()[0].textContent).toContain('動画');
  });

  /** storage の ContentTypeBreakdown と同じ流儀。空のバーは出さない */
  it('作品が1件も無ければバーを出さずその旨を伝える', () => {
    render(<ContentTypeSection library={library([breakdown('manga', '漫画')])} />);

    expect(screen.getByText('作品がまだありません')).toBeInTheDocument();
    expect(screen.queryAllByTestId('content-type-bar-segment')).toHaveLength(0);
    expect(screen.queryByRole('group', { name: '指標' })).not.toBeInTheDocument();
  });

  /**
   * 作品はあるのに選んだ指標だけ 0 のことがある（未閲覧の蔵書 → 閲覧時間 0）。
   * 「作品がまだありません」は誤報になるので別の文言にし、指標は切り替えられるまま残す。
   */
  it('選んだ指標に記録が無いときは指標名を添えて伝える', async () => {
    const user = userEvent.setup();
    render(<ContentTypeSection library={library([breakdown('manga', '漫画', { count: 5 })])} />);

    await user.click(screen.getByRole('button', { name: '閲覧時間' }));

    expect(screen.getByText('閲覧時間の記録がありません')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '指標' })).toBeInTheDocument();
  });

  it('値が0の種別は凡例から外す', () => {
    render(
      <ContentTypeSection
        library={library([
          breakdown('manga', '漫画', { count: 3 }),
          breakdown('novel', '小説', { count: 0 })
        ])}
      />
    );

    expect(legendRows()).toHaveLength(1);
    expect(screen.queryByText('小説')).not.toBeInTheDocument();
  });

  /** 表に無い種別（マスタで追加された種別）はサーバーの名前で出す */
  it('未知の種別はサーバーの表示名を使う', () => {
    render(<ContentTypeSection library={library([breakdown('podcast', '配信', { count: 2 })])} />);

    expect(screen.getByText('配信')).toBeInTheDocument();
  });

  it('数値列は固定幅の等幅数字にする', () => {
    render(<ContentTypeSection library={MANGA_AND_VIDEO} />);

    const value = screen.getByText('30件');
    expect(value.className).toContain('tabular-nums');
    expect(value.className).toMatch(/\bw-/);
  });
});
