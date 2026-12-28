import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ActivitySummarySection } from './ActivitySummarySection';
import type { StatsActivity } from '../../../services/api';

/** 指定しなかったフィールドは 0。統計の totals は「観測されなかった = 0」で埋まる */
function totals(overrides: Partial<StatsActivity['totals']> = {}): StatsActivity['totals'] {
  return {
    activeMs: 0,
    contentMs: 0,
    sessions: 0,
    countedSessions: 0,
    readPages: 0,
    skimmedPages: 0,
    readChars: 0,
    skimmedChars: 0,
    viewedContents: 0,
    ...overrides
  };
}

const HOUR = 3_600_000;

describe('ActivitySummarySection', () => {
  it('権限が無い節は静かに消す（エラーを出さない）', () => {
    const { container } = render(
      <ActivitySummarySection activity={{ totals: totals({ activeMs: HOUR }) }} forbidden />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('読み込み中はタイルと同じ高さのプレースホルダーを出す', () => {
    render(<ActivitySummarySection activity={null} isLoading />);

    expect(screen.getByTestId('section-skeleton')).toHaveAttribute('aria-hidden', 'true');
  });

  /** 読み込みが終わっても data が無いのは取得失敗。エラー表示はページの責務なので節は黙る */
  it('取得できなかったときは何も描かない', () => {
    const { container } = render(<ActivitySummarySection activity={null} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('総閲覧時間・閲覧回数・作品数をタイルで並べる', () => {
    render(
      <ActivitySummarySection
        activity={{
          totals: totals({ activeMs: 2.5 * HOUR, countedSessions: 42, viewedContents: 7 })
        }}
      />
    );

    expect(screen.getByText('総閲覧時間')).toBeInTheDocument();
    expect(screen.getByText('2時間30分')).toBeInTheDocument();
    expect(screen.getByText('42回')).toBeInTheDocument();
    expect(screen.getByText('7件')).toBeInTheDocument();
  });

  /**
   * ページ数・文字数は作品種別に依存する（動画しか見ない蔵書では常に 0）。
   * 常時 0 のタイルを並べても情報が無いので、記録がある時だけ出す。
   */
  it('ページ数・文字数は記録がある時だけ出す', () => {
    const { rerender } = render(
      <ActivitySummarySection activity={{ totals: totals({ activeMs: HOUR }) }} />
    );

    expect(screen.queryByText('総ページ数')).not.toBeInTheDocument();
    expect(screen.queryByText('総文字数')).not.toBeInTheDocument();

    rerender(
      <ActivitySummarySection
        activity={{ totals: totals({ activeMs: HOUR, readPages: 1234, readChars: 98_765 }) }}
      />
    );

    expect(screen.getByText('1,234ページ')).toBeInTheDocument();
    expect(screen.getByText('98,765文字')).toBeInTheDocument();
  });

  it('ざっと見の補足は記録がある時だけ添える', () => {
    const { rerender } = render(
      <ActivitySummarySection activity={{ totals: totals({ readPages: 10 }) }} />
    );

    expect(screen.queryByText(/ざっと見/)).not.toBeInTheDocument();

    rerender(
      <ActivitySummarySection activity={{ totals: totals({ readPages: 10, skimmedPages: 3 }) }} />
    );

    expect(screen.getByText('ざっと見 3ページ')).toBeInTheDocument();
  });

  it('全ての値が0なら空のタイルを並べず記録が無い旨を出す', () => {
    render(<ActivitySummarySection activity={{ totals: totals() }} />);

    expect(screen.getByText('この期間の閲覧記録はありません')).toBeInTheDocument();
    expect(screen.queryByText('総閲覧時間')).not.toBeInTheDocument();
  });

  /** 作品尺（contentMs）は動画・音声にしか存在しない。0 のまま切り替えても 0 秒しか出ない */
  it('作品尺の記録が無ければ基準の切り替えを出さない', () => {
    render(<ActivitySummarySection activity={{ totals: totals({ activeMs: HOUR }) }} />);

    expect(screen.queryByRole('group', { name: '時間の基準' })).not.toBeInTheDocument();
  });

  it('作品尺があれば壁時計と切り替えられる', async () => {
    const user = userEvent.setup();
    render(
      <ActivitySummarySection
        activity={{ totals: totals({ activeMs: HOUR, contentMs: 3 * HOUR }) }}
      />
    );

    expect(screen.getByText('1時間')).toBeInTheDocument();
    expect(screen.getByText('画面を開いていた実時間')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '作品尺' }));

    expect(screen.getByText('3時間')).toBeInTheDocument();
    expect(screen.getByText('動画・音声が進んだ時間')).toBeInTheDocument();
  });

  it('選択中の基準を aria-pressed で示す', () => {
    render(
      <ActivitySummarySection activity={{ totals: totals({ activeMs: HOUR, contentMs: HOUR }) }} />
    );

    expect(screen.getByRole('button', { name: '壁時計' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '作品尺' })).toHaveAttribute('aria-pressed', 'false');
  });

  /**
   * 種別が変わって作品尺が消えたとき、選択が「作品尺」のまま残ると 0 秒が出続ける。
   * 切り替えを隠すだけでなく表示側の基準も壁時計へ戻す。
   */
  it('作品尺が無くなったら壁時計の値へ戻す', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ActivitySummarySection
        activity={{ totals: totals({ activeMs: HOUR, contentMs: 3 * HOUR }) }}
      />
    );
    await user.click(screen.getByRole('button', { name: '作品尺' }));

    rerender(
      <ActivitySummarySection activity={{ totals: totals({ activeMs: 2 * HOUR, contentMs: 0 }) }} />
    );

    expect(screen.getByText('2時間')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '時間の基準' })).not.toBeInTheDocument();
  });

  it('空振りを除いた回数であることを補足する', () => {
    render(
      <ActivitySummarySection
        activity={{ totals: totals({ sessions: 50, countedSessions: 42 }) }}
      />
    );

    expect(screen.getByText('3秒未満の空振りを除く')).toBeInTheDocument();
  });
});
