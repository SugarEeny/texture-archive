import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EntityLinksPanel } from './EntityLinksPanel';
import { toLinkRows } from '@/utils/entityLinkRows';
import type { LinkRow } from '@/utils/entityLinkRows';
import type { EntityLink } from '@/services/api';

// Radix の DropdownMenu は pointerdown で開くため userEvent を使う
// （jsdom では body の pointer-events 判定を無効化する必要がある）
const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

const PLATFORMS = [
  { id: 10, name: 'サンプルストアA', iconPath: 'platforms/10/icon.webp' },
  { id: 11, name: 'サンプルストアB', iconPath: null }
];

function link(over: Partial<EntityLink> = {}): EntityLink {
  return {
    id: 1,
    url: 'https://example.com/a',
    label: null,
    sortOrder: 0,
    platform: null,
    resolvedBy: null,
    ...over
  };
}

/** パネルは制御コンポーネントなので、テストからも実際の使われ方どおり state を持たせる */
function Harness({ initial = [] as EntityLink[] }) {
  const [rows, setRows] = useState<LinkRow[]>(() => toLinkRows(initial));
  return <EntityLinksPanel value={rows} onChange={setRows} platforms={PLATFORMS} />;
}

function rowAt(index: number) {
  return within(screen.getAllByRole('listitem')[index]);
}

function urlInputs() {
  return screen.getAllByLabelText('リンクURL') as HTMLInputElement[];
}

describe('EntityLinksPanel', () => {
  it('リンクが無いときは行を描画しない', () => {
    render(<Harness />);
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('既存のリンクが URL 入力欄に初期表示される', () => {
    render(<Harness initial={[link({ url: 'https://example.com/a' })]} />);
    expect(urlInputs()[0]).toHaveValue('https://example.com/a');
  });

  it('「リンクを追加」で空の行が増える', async () => {
    const user = setupUser();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'リンクを追加' }));
    expect(urlInputs()).toHaveLength(1);
    expect(urlInputs()[0]).toHaveValue('');
  });

  it('URL を入力すると入力欄に反映される', async () => {
    const user = setupUser();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'リンクを追加' }));
    await user.type(urlInputs()[0], 'https://example.net');
    expect(urlInputs()[0]).toHaveValue('https://example.net');
  });

  it('削除で行が消える', async () => {
    const user = setupUser();
    render(
      <Harness
        initial={[
          link({ id: 1, url: 'https://example.com/1' }),
          link({ id: 2, url: 'https://example.com/2' })
        ]}
      />
    );
    await user.click(rowAt(0).getByRole('button', { name: '削除' }));
    expect(urlInputs()).toHaveLength(1);
    expect(urlInputs()[0]).toHaveValue('https://example.com/2');
  });

  it('下へ移動で並びが入れ替わる', async () => {
    const user = setupUser();
    render(
      <Harness
        initial={[
          link({ id: 1, url: 'https://example.com/1' }),
          link({ id: 2, url: 'https://example.com/2' })
        ]}
      />
    );
    await user.click(rowAt(0).getByRole('button', { name: '下へ移動' }));
    expect(urlInputs().map((i) => i.value)).toEqual([
      'https://example.com/2',
      'https://example.com/1'
    ]);
  });

  it('上へ移動で並びが入れ替わる', async () => {
    const user = setupUser();
    render(
      <Harness
        initial={[
          link({ id: 1, url: 'https://example.com/1' }),
          link({ id: 2, url: 'https://example.com/2' })
        ]}
      />
    );
    await user.click(rowAt(1).getByRole('button', { name: '上へ移動' }));
    expect(urlInputs().map((i) => i.value)).toEqual([
      'https://example.com/2',
      'https://example.com/1'
    ]);
  });

  it('ラベルは既定では隠れていて、「ラベルを編集」で開くと入力できる', async () => {
    const user = setupUser();
    render(<Harness initial={[link({ url: 'https://example.com/a' })]} />);
    expect(screen.queryByLabelText('リンクのラベル')).not.toBeInTheDocument();
    await user.click(rowAt(0).getByRole('button', { name: 'ラベルを編集' }));
    await user.type(screen.getByLabelText('リンクのラベル'), '本店');
    expect(screen.getByLabelText('リンクのラベル')).toHaveValue('本店');
  });

  it('ラベルが既に付いている行は最初から開いている（隠れた入力に気付けないため）', () => {
    render(<Harness initial={[link({ url: 'https://example.com/a', label: '本店' })]} />);
    expect(screen.getByLabelText('リンクのラベル')).toHaveValue('本店');
  });

  it('http(s) 以外の URL はエラーを表示する', async () => {
    const user = setupUser();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'リンクを追加' }));
    await user.type(urlInputs()[0], 'javascript:alert(1)');
    expect(rowAt(0).getByRole('alert')).toBeInTheDocument();
    expect(urlInputs()[0]).toHaveAttribute('aria-invalid', 'true');
  });

  it('未入力の行はエラーにしない', async () => {
    const user = setupUser();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'リンクを追加' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('先頭の「上へ移動」と末尾の「下へ移動」は押せない', () => {
    render(
      <Harness
        initial={[
          link({ id: 1, url: 'https://example.com/1' }),
          link({ id: 2, url: 'https://example.com/2' })
        ]}
      />
    );
    expect(rowAt(0).getByRole('button', { name: '上へ移動' })).toBeDisabled();
    expect(rowAt(1).getByRole('button', { name: '下へ移動' })).toBeDisabled();
  });
});

describe('EntityLinksPanel プラットフォームバッジ', () => {
  it('未解決の行は「未判定」と表示する', () => {
    render(<Harness initial={[link({ platform: null, resolvedBy: null })]} />);
    expect(rowAt(0).getByRole('button', { name: /プラットフォームを選択/ })).toHaveTextContent(
      '未判定'
    );
  });

  it('サーバーが解決したプラットフォーム名を表示する', () => {
    render(<Harness initial={[link({ platform: PLATFORMS[0], resolvedBy: 'domain' })]} />);
    expect(rowAt(0).getByRole('button', { name: /プラットフォームを選択/ })).toHaveTextContent(
      'サンプルストアA'
    );
  });

  // アイコンは名前の隣に並ぶ装飾（alt='' = ロールを持たない）なので DOM から直接探す
  it('iconPath があればアイコン画像を出す', () => {
    render(<Harness initial={[link({ platform: PLATFORMS[0], resolvedBy: 'domain' })]} />);
    expect(screen.getAllByRole('listitem')[0].querySelector('img')).toHaveAttribute(
      'src',
      '/api/media/platforms/10/icon?v=icon.webp'
    );
  });

  it('iconPath が無ければ画像を出さない（汎用アイコンで代替する）', () => {
    render(<Harness initial={[link({ platform: PLATFORMS[1], resolvedBy: 'domain' })]} />);
    expect(screen.getAllByRole('listitem')[0].querySelector('img')).toBeNull();
  });

  it('バッジを押すと「自動判定」と登録済みプラットフォームが並ぶ', async () => {
    const user = setupUser();
    render(<Harness initial={[link()]} />);
    await user.click(rowAt(0).getByRole('button', { name: /プラットフォームを選択/ }));
    expect(await screen.findByRole('menuitem', { name: '自動判定' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /サンプルストアA/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /サンプルストアB/ })).toBeInTheDocument();
  });

  it('プラットフォームを選ぶとバッジがそのプラットフォームになる', async () => {
    const user = setupUser();
    render(<Harness initial={[link()]} />);
    await user.click(rowAt(0).getByRole('button', { name: /プラットフォームを選択/ }));
    await user.click(await screen.findByRole('menuitem', { name: /サンプルストアA/ }));
    expect(rowAt(0).getByRole('button', { name: /プラットフォームを選択/ })).toHaveTextContent(
      'サンプルストアA'
    );
  });

  it('「自動判定」に戻すと未判定の表示になる', async () => {
    const user = setupUser();
    render(<Harness initial={[link({ platform: PLATFORMS[0], resolvedBy: 'manual' })]} />);
    await user.click(rowAt(0).getByRole('button', { name: /プラットフォームを選択/ }));
    await user.click(await screen.findByRole('menuitem', { name: '自動判定' }));
    expect(rowAt(0).getByRole('button', { name: /プラットフォームを選択/ })).toHaveTextContent(
      '未判定'
    );
  });

  it('メニューは UnifiedModal のカードより手前に開く（z-[80] 規約）', async () => {
    const user = setupUser();
    render(<Harness initial={[link()]} />);
    await user.click(rowAt(0).getByRole('button', { name: /プラットフォームを選択/ }));
    const menu = await screen.findByRole('menu');
    expect(menu.className).toContain('z-[80]');
  });
});

describe('EntityLinksPanel 幅に応じた組み（container query）', () => {
  // jsdom では container query が効かないので、クラスの有無だけを確かめる
  it('根は @container を持つ', () => {
    const { container } = render(<Harness initial={[link()]} />);
    expect(container.firstElementChild).toHaveClass('@container');
  });

  it('見出し（プラットフォーム / URL）は行があるときだけ出し、狭いときは隠す', () => {
    const { unmount } = render(<Harness />);
    expect(screen.queryByTestId('link-columns-header')).not.toBeInTheDocument();
    unmount();
    render(<Harness initial={[link()]} />);
    const header = screen.getByTestId('link-columns-header');
    expect(header).toHaveClass('hidden', '@lg:grid');
    expect(header).toHaveTextContent('プラットフォーム');
  });

  it('ラベル欄は広いとき URL の左端にそろう', async () => {
    render(<Harness initial={[link()]} />);
    await userEvent.click(screen.getByRole('button', { name: 'ラベルを編集' }));
    expect(screen.getByLabelText('リンクのラベル')).toHaveClass('@lg:col-start-2');
  });

  it('scrollable={false} なら ul に max-h-64 を付けない（既定では付く）', () => {
    const { unmount } = render(<Harness initial={[link()]} />);
    expect(screen.getByRole('list')).toHaveClass('max-h-64', 'overflow-y-auto');
    unmount();
    render(
      <EntityLinksPanel
        value={toLinkRows([link()])}
        onChange={() => {}}
        platforms={PLATFORMS}
        scrollable={false}
      />
    );
    expect(screen.getByRole('list')).not.toHaveClass('max-h-64');
  });
});
