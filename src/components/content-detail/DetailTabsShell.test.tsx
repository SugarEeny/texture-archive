import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DetailTabsShell } from './DetailTabsShell';
import {
  DEFAULT_DETAIL_TAB,
  type DetailTabId,
  type DetailTabSource
} from '../../utils/contentDetailTabs';

const RENDER = {
  info: <p>情報の中身</p>,
  files: <p>ファイルの中身</p>,
  bookmarks: <p>しおりの中身</p>,
  variants: <p>バリアントの中身</p>,
  series: <p>シリーズの中身</p>
};

/** 状態は呼び出し側が持つ（レールからバリアントタブを開けるようにするため）。
    テストでは押した結果を見たいので、ここで最小の器を用意する */
function Harness(props: { source: DetailTabSource }) {
  const [tab, setTab] = useState<DetailTabId>(DEFAULT_DETAIL_TAB);
  return (
    <DetailTabsShell source={props.source} render={RENDER} requested={tab} onRequest={setTab} />
  );
}

function source(over: Partial<DetailTabSource> = {}): DetailTabSource {
  return {
    files: [],
    bookmarks: [],
    fileSource: null,
    childVariants: [],
    seriesId: null,
    relatedSeries: [],
    relations: [],
    nextWork: null,
    ...over
  } as DetailTabSource;
}

describe('DetailTabsShell', () => {
  it('既定で「情報」タブが開いている', () => {
    render(<Harness source={source()} />);
    expect(screen.getByText('情報の中身')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /情報/ })).toHaveAttribute('aria-selected', 'true');
  });

  // タブにした目的の一つが DOM を減らすこと。非アクティブの中身は描かない
  it('非アクティブなタブの中身は DOM に無い', () => {
    render(<Harness source={source()} />);
    expect(screen.queryByText('ファイルの中身')).not.toBeInTheDocument();
    expect(screen.queryByText('しおりの中身')).not.toBeInTheDocument();
  });

  it('タブを押すと中身が入れ替わる', async () => {
    render(<Harness source={source()} />);
    await userEvent.click(screen.getByRole('tab', { name: /ファイル/ }));
    expect(screen.getByText('ファイルの中身')).toBeInTheDocument();
    expect(screen.queryByText('情報の中身')).not.toBeInTheDocument();
  });

  it('件数はファイル・しおりに出て、情報には出ない', () => {
    render(<Harness source={source({ files: [{ fileIndex: 0 }, { fileIndex: 1 }] as never })} />);
    expect(screen.getByRole('tab', { name: /ファイル/ })).toHaveTextContent('2');
    expect(screen.getByRole('tab', { name: /情報/ }).textContent).toBe('情報');
  });

  it('記事の専用タブは出ない（記事は作品としてバリアントタブに並ぶ）', () => {
    render(<Harness source={source()} />);
    expect(screen.queryByRole('tab', { name: /記事/ })).not.toBeInTheDocument();
  });

  // 71作品中バリアント有は2件・シリーズ所属は27件。無い作品でタブだけ並べない
  it('概念が無いタブ（バリアント・シリーズ）は出ない', () => {
    render(<Harness source={source()} />);
    expect(screen.queryByRole('tab', { name: /バリアント/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /シリーズ/ })).not.toBeInTheDocument();
  });

  it('概念があればそのタブが出て中身も出せる', async () => {
    render(
      <Harness
        source={source({
          childVariants: [{ id: 2 }] as never,
          seriesId: 3,
          relatedSeries: [{ id: 4 }] as never
        })}
      />
    );
    await userEvent.click(screen.getByRole('tab', { name: /バリアント/ }));
    expect(screen.getByText('バリアントの中身')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /シリーズ/ }));
    expect(screen.getByText('シリーズの中身')).toBeInTheDocument();
  });

  // 素の数字だとラベルと同じ字面で並び、どこまでが名前か読み取りに一拍かかる
  it('件数は丸バッジで出し、選択中はアクセント塗りになる', async () => {
    render(<Harness source={source({ files: [{ fileIndex: 0 }] as never })} />);
    const badge = screen.getByText('1');
    expect(badge.className).toContain('rounded-full');
    expect(badge.className).toContain('bg-muted');
    await userEvent.click(screen.getByRole('tab', { name: /ファイル/ }));
    expect(screen.getByText('1').className).toContain('bg-primary');
  });

  // 6タブは 375px で必ず溢れる。横スクロールはスクロールバーを隠しているぶん
  // 「右にまだある」ことが見た目で分からない
  it('タブバーは折り返す（横スクロールにしない）', () => {
    render(<Harness source={source()} />);
    const bar = screen.getByRole('tablist');
    expect(bar.className).toContain('flex-wrap');
    expect(bar.className).not.toContain('overflow-x-auto');
  });

  // 帯には面を敷かない（§6.3）。下線も持たせず、チップの並びだけで見せる
  it('タブバーは面も下線も持たない', () => {
    render(<Harness source={source()} />);
    const bar = screen.getByRole('tablist');
    expect(bar.className).not.toContain('border-b');
    expect(bar.className).not.toContain('bg-');
  });

  // 選択中は面 + 文字色の対（docs/design_system.md §6）。片方だけ見ると回帰を拾えない
  it('選択中のタブは面と文字色の両方を持つ', async () => {
    render(<Harness source={source()} />);
    const tab = screen.getByRole('tab', { name: /情報/ });
    expect(tab.className).toContain('bg-primary-soft');
    expect(tab.className).toContain('text-primary');
    await userEvent.click(screen.getByRole('tab', { name: /ファイル/ }));
    expect(tab.className).not.toContain('bg-primary-soft');
  });

  // 作品が変わってそのタブが消えたときに何も出ない状態を作らない
  it('押されたタブが消えたら既定へ落ちる', () => {
    render(
      <DetailTabsShell
        source={source()}
        render={RENDER}
        requested='variants'
        onRequest={() => {}}
      />
    );
    expect(screen.getByText('情報の中身')).toBeInTheDocument();
  });
});
