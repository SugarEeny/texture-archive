import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HealthSection } from './HealthSection';
import type { StatsHealth } from '../../../services/api';

const GB = 1024 ** 3;

type HealthData = Pick<StatsHealth, 'health' | 'seriesGaps' | 'variantBytes' | 'trash'>;

function healthData(overrides: Partial<HealthData> = {}): HealthData {
  return {
    health: { total: 0, untagged: 0, unrated: 0, missingThumbnail: 0, noSeries: 0 },
    seriesGaps: [],
    variantBytes: 0,
    trash: { count: 0, bytes: 0 },
    ...overrides
  };
}

const METADATA = healthData({
  health: { total: 100, untagged: 25, unrated: 40, missingThumbnail: 3, noSeries: 60 }
});

const GAPS = healthData({
  health: { total: 100, untagged: 0, unrated: 0, missingThumbnail: 0, noSeries: 0 },
  seriesGaps: [{ seriesId: 7, title: 'ある全集', from: 1, to: 5, missing: [2, 4] }]
});

const TRASH = healthData({
  trash: {
    count: 4,
    bytes: GB,
    contents: [{ id: 9, title: '消した作品', bytes: GB, deletedAt: '2026-08-01T00:00:00.000Z' }]
  }
});

function renderSection(props: Parameters<typeof HealthSection>[0]) {
  return render(
    <MemoryRouter>
      <HealthSection {...props} />
    </MemoryRouter>
  );
}

describe('HealthSection（取得状態）', () => {
  it('権限が無い節は静かに消す', () => {
    const { container } = renderSection({ health: METADATA, forbidden: true });

    expect(container).toBeEmptyDOMElement();
  });

  it('読み込み中はプレースホルダーを出す', () => {
    renderSection({ health: null, isLoading: true });

    expect(screen.getByTestId('section-skeleton')).toHaveAttribute('aria-hidden', 'true');
  });

  it('取得できなかったときは何も描かない', () => {
    const { container } = renderSection({ health: null });

    expect(container).toBeEmptyDOMElement();
  });

  it('失敗時は日本語のメッセージを出す', () => {
    renderSection({ health: null, error: '蔵書の健全性の取得に失敗しました' });

    expect(screen.getByText('蔵書の健全性の取得に失敗しました')).toBeInTheDocument();
  });

  /** 蔵書が空のときに 0件・0% の行やゴミ箱の空カードを並べても読む価値が無い */
  it('蔵書もゴミ箱も空なら節ごと消す', () => {
    const { container } = renderSection({ health: healthData() });

    expect(container).toBeEmptyDOMElement();
  });
});

describe('HealthSection（メタデータの欠落）', () => {
  it('欠落を件数と率の両方で出す', () => {
    renderSection({ health: METADATA });

    expect(screen.getByRole('region', { name: '蔵書の健全性' })).toBeInTheDocument();
    expect(screen.getByText('未タグ')).toBeInTheDocument();
    expect(screen.getByText('25件')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
    expect(screen.getByText('サムネイル欠落')).toBeInTheDocument();
    expect(screen.getByText('3%')).toBeInTheDocument();
  });

  it('バーの幅を蔵書全体に対する率に合わせる', () => {
    renderSection({ health: METADATA });

    const bars = screen.getAllByTestId('health-bar-fill');
    expect(bars[0]).toHaveStyle({ width: '25%' });
    expect(bars[3]).toHaveStyle({ width: '60%' });
  });

  /** 全部埋まっているのに 0% のバーを 4 本並べない（storage の空バーと同じ扱い） */
  it('欠落が無ければバーを出さずその旨を伝える', () => {
    renderSection({
      health: healthData({
        health: { total: 50, untagged: 0, unrated: 0, missingThumbnail: 0, noSeries: 0 }
      })
    });

    expect(screen.getByText('欠落はありません')).toBeInTheDocument();
    expect(screen.queryAllByTestId('health-bar-fill')).toHaveLength(0);
  });

  it('作品が1件も無ければ欠落のカードを出さない', () => {
    renderSection({ health: healthData({ trash: { count: 1, bytes: GB } }) });

    expect(screen.queryByText('メタデータの欠落')).not.toBeInTheDocument();
  });

  /**
   * `statsDrilldown.ts` の JSDoc のとおり、「タグ0件」「未評価」を表せる既存フィルタが無い。
   * 数字とドリルダウン先の件数が食い違うくらいなら、リンクを張らないほうがよい。
   */
  it('未タグ・未評価にはリンクを張らない', () => {
    renderSection({ health: METADATA });

    expect(screen.getByText('未タグ').closest('a')).toBeNull();
    expect(screen.getByText('未評価').closest('a')).toBeNull();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});

describe('HealthSection（シリーズの巻抜け）', () => {
  it('欠番と範囲を出しシリーズの作品一覧へリンクする', () => {
    renderSection({ health: GAPS });

    expect(screen.getByRole('link', { name: 'ある全集' })).toHaveAttribute(
      'href',
      '/contents?seriesId=7'
    );
    expect(screen.getByText('2, 4巻')).toBeInTheDocument();
    expect(screen.getByText('1〜5巻')).toBeInTheDocument();
  });

  it('欠番が多いときは先頭だけ出して残りは件数で伝える', () => {
    renderSection({
      health: healthData({
        seriesGaps: [
          {
            seriesId: 7,
            title: 'ある全集',
            from: 1,
            to: 20,
            missing: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
          }
        ]
      })
    });

    expect(screen.getByText('1, 2, 3, 4, 5, 6, 7, 8巻 ほか4件')).toBeInTheDocument();
  });

  it('巻抜けが無ければそのカードを出さない', () => {
    renderSection({ health: METADATA });

    expect(screen.queryByText('シリーズの巻抜け')).not.toBeInTheDocument();
  });
});

describe('HealthSection（重複容量とゴミ箱）', () => {
  it('バリアントの重複容量をバイト表記で出す', () => {
    renderSection({ health: healthData({ variantBytes: 2 * GB }) });

    expect(screen.getByText('バリアントの重複容量')).toBeInTheDocument();
    expect(screen.getByText('2.00 GB')).toBeInTheDocument();
  });

  it('重複が無ければそのカードを出さない', () => {
    renderSection({ health: METADATA });

    expect(screen.queryByText('バリアントの重複容量')).not.toBeInTheDocument();
  });

  it('ゴミ箱の件数と容量を出しゴミ箱へリンクする', () => {
    renderSection({ health: TRASH });

    expect(screen.getByText('4件が削除待ち')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ゴミ箱を開く' })).toHaveAttribute(
      'href',
      '/contents?trash=true'
    );
  });

  it('ゴミ箱が空ならそのカードを出さない', () => {
    renderSection({ health: METADATA });

    expect(screen.queryByText('ゴミ箱')).not.toBeInTheDocument();
  });

  it('admin には作品別の明細を出す', () => {
    renderSection({ health: TRASH });

    const rows = screen.getAllByTestId('trash-content-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('消した作品');
    expect(rows[0].textContent).toContain('1.00 GB');
  });

  /**
   * 非 admin にはサーバーが `trash.contents` を返さない（削除済み作品のタイトルが漏れるため）。
   * 合計だけで描けること = undefined で落ちないことをここで固定する。
   */
  it('明細が返らない非 admin でも合計だけで描ける', () => {
    renderSection({ health: healthData({ trash: { count: 4, bytes: GB } }) });

    expect(screen.getByText('4件が削除待ち')).toBeInTheDocument();
    expect(screen.queryAllByTestId('trash-content-row')).toHaveLength(0);
  });

  it('明細が空配列でも一覧の見出しを出さない', () => {
    renderSection({ health: healthData({ trash: { count: 4, bytes: GB, contents: [] } }) });

    expect(screen.queryAllByTestId('trash-content-row')).toHaveLength(0);
  });
});

describe('HealthSection（体裁）', () => {
  it('数値列は固定幅の等幅数字にする', () => {
    renderSection({ health: METADATA });

    const value = screen.getByText('25件');
    expect(value.className).toContain('tabular-nums');
    expect(value.className).toMatch(/\bw-/);
  });

  it('名前列は省略表示にする', () => {
    renderSection({ health: GAPS });

    const title = screen.getByRole('link', { name: 'ある全集' });
    expect(title.className).toContain('truncate');
    expect(title.className).toContain('min-w-0');
    expect(title.className).toContain('flex-1');
  });

  /**
   * `truncate`（= `white-space: nowrap`）を含む行は min-content 幅が「省略前の全文の幅」になる。
   * grid に基底のカラム定義が無いと暗黙トラックが `auto` = `minmax(min-content, max-content)` になり、
   * トラックがその min-content まで押し広げられてスマホでページごと横スクロールした。
   * `grid-cols-1`（= `repeat(1, minmax(0, 1fr))`）で min を 0 に落として防ぐ。
   * jsdom はレイアウトを計算しないため className で固定する。
   */
  it('重複容量とゴミ箱を囲む grid に基底のカラム定義を持たせる', () => {
    renderSection({ health: healthData({ variantBytes: GB, trash: { count: 1, bytes: GB } }) });

    const grid = screen.getByText('バリアントの重複容量').closest('section')?.parentElement;
    expect(grid?.className).toContain('grid-cols-1');
  });

  /**
   * ゴミ箱行の固定列は削除日 96px + 容量 80px + gap 24px = 200px。320px 端末では
   * カード内の 246px からこれを引いた 46px しかタイトルに残らず約3文字で切れる。
   * 判断に使わない削除日を sm 未満で落とすとタイトルは 154px 使える（実測）。
   * 同ファイルの欠落バー・巻範囲、storage/ContentSizeRow のバーと同じイディオム。
   */
  it('ゴミ箱行の削除日はスマホ幅で隠してタイトルに幅を渡す', () => {
    renderSection({ health: TRASH });

    const deletedAt = screen.getByText('2026/8/1');
    expect(deletedAt.className).toContain('hidden');
    expect(deletedAt.className).toContain('sm:block');
  });
});
