import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DetailRelatedSeries } from './DetailRelatedSeries';
import { ContentDetailSeriesItem } from '../../types/ui';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

const items: ContentDetailSeriesItem[] = [
  {
    id: 2,
    title: 'シリーズ Vol.2',
    thumbnailUrl: null,
    contentTypeId: 'novel',
    volNumber: 2,
    progressPercent: 40,
    isCompleted: false
  },
  {
    // 巻数未設定（チップを出さない側の検証を兼ねる）
    id: 3,
    title: 'シリーズ Vol.3',
    thumbnailUrl: '/api/media/3/thumbnail',
    contentTypeId: 'manga',
    volNumber: null,
    progressPercent: 100,
    isCompleted: true
  }
];

/** currentId は「並びに含まれていない id」を既定にして、表示中の検証と分ける */
function renderSeries(props: Partial<Parameters<typeof DetailRelatedSeries>[0]> = {}) {
  return render(
    <DetailRelatedSeries items={items} currentId={99} seriesTitle='テストシリーズ' {...props} />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('DetailRelatedSeries', () => {
  it('空配列の場合は何も表示しない', () => {
    const { container } = renderSeries({ items: [] });
    expect(container.firstChild).toBeNull();
  });

  it('見出しはシリーズ名', () => {
    renderSeries();
    expect(screen.getByRole('heading', { name: 'テストシリーズ' })).toBeInTheDocument();
  });

  it('シリーズ名が無ければ既定の見出しへ落ちる', () => {
    renderSeries({ seriesTitle: null });
    expect(screen.getByRole('heading', { name: '同じシリーズの作品' })).toBeInTheDocument();
  });

  // series テーブルは id と title しか持たず総巻数を知らないので「全6巻」とは書けない
  it('持っている巻の数と読了数を要約する', () => {
    renderSeries();
    expect(screen.getByText('所持 2巻 · 1巻まで読了')).toBeInTheDocument();
  });

  it('1巻も読了していなければ読了の部分を出さない', () => {
    renderSeries({ items: [items[0]!] });
    expect(screen.getByText('所持 1巻')).toBeInTheDocument();
  });

  it('各アイテムのタイトルが表示される', () => {
    renderSeries();
    expect(screen.getByText('シリーズ Vol.2')).toBeInTheDocument();
    expect(screen.getByText('シリーズ Vol.3')).toBeInTheDocument();
  });

  it('thumbnailUrl があるアイテムに img が表示される', () => {
    renderSeries();
    expect(screen.getByRole('img', { name: 'シリーズ Vol.3' })).toHaveAttribute(
      'src',
      '/api/media/3/thumbnail'
    );
  });

  it('thumbnailUrl が無いアイテムは種別プレースホルダーを表示する', () => {
    renderSeries();
    expect(screen.getByRole('img', { name: '文章' })).toBeInTheDocument();
  });

  it('カードをクリックすると該当作品の詳細へ遷移する', async () => {
    renderSeries();
    await userEvent.click(screen.getByRole('button', { name: /シリーズ Vol\.2/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/2');
  });

  it('seriesId があれば見出しからシリーズページへ遷移できる', async () => {
    renderSeries({ seriesId: 7 });
    await userEvent.click(screen.getByRole('button', { name: 'テストシリーズ' }));
    expect(mockNavigate).toHaveBeenCalledWith('/series/7');
  });

  it('seriesId が無い場合、見出しはボタンにならない', () => {
    renderSeries();
    expect(screen.queryByRole('button', { name: 'テストシリーズ' })).not.toBeInTheDocument();
  });

  describe('今開いている巻', () => {
    // 除くと自分がシリーズのどこにいるか分からない（サーバ側は includeSelf で対応）
    it('並びの中で「表示中」として示し、押せなくする', () => {
      renderSeries({ currentId: 2 });
      expect(screen.getByText('表示中')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /シリーズ Vol\.2/ })).not.toBeInTheDocument();
    });

    it('他の巻は状態を言葉で添える', () => {
      renderSeries({ currentId: 2 });
      expect(screen.getByText('読了')).toBeInTheDocument();
    });

    it('途中まで読んだ巻は割合で出す', () => {
      renderSeries({ currentId: 99 });
      expect(screen.getByText('40%')).toBeInTheDocument();
    });

    it('未読の巻は「未読」', () => {
      renderSeries({
        items: [{ ...items[0]!, progressPercent: 0, isCompleted: false }]
      });
      expect(screen.getByText('未読')).toBeInTheDocument();
    });
  });

  it('巻数があるアイテムには巻数チップが出る', () => {
    renderSeries();
    expect(screen.getByText('第2巻')).toBeInTheDocument();
  });

  // volNumber は Float?。1.5 巻を「第2巻」や「第1巻」に丸めると別の巻を指してしまう
  it('小数の巻数はそのまま表示する', () => {
    renderSeries({ items: [{ ...items[0]!, volNumber: 1.5 }] });
    expect(screen.getByText('第1.5巻')).toBeInTheDocument();
  });

  it('巻数が無いアイテムには巻数チップを出さない', () => {
    renderSeries({ items: [items[1]!] });
    expect(screen.queryByText(/^第.*巻$/)).not.toBeInTheDocument();
  });

  it('各アイテムに進捗バーが出る', () => {
    renderSeries();
    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(2);
    expect(bars[0]).toHaveAttribute('aria-valuenow', '40');
    expect(bars[0]).toHaveStyle({ width: '40%' });
  });

  // 完了は色で区別する（進行中 = アクセント / 完了 = 前景）。作品画像の上なので固定色のまま
  it('視聴完了のアイテムは完了色のバーになる', () => {
    renderSeries();
    const bars = screen.getAllByRole('progressbar');
    expect(bars[0]).toHaveClass('bg-on-art-accent');
    expect(bars[1]).toHaveClass('bg-on-art-fg');
  });
});
