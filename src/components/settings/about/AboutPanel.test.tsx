import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMockLicenseIndex, mockLicenseFetch } from '@/test-utils/mockLicenses';
import { AboutPanel } from './AboutPanel';

// jsdom は高さを測れず 0 件しか描かないので、素のリストにする
vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[];
    itemContent: (i: number, item: unknown) => React.ReactNode;
  }) => (
    <div>
      {data.map((item, i) => (
        <div key={i}>{itemContent(i, item)}</div>
      ))}
    </div>
  )
}));

const index = createMockLicenseIndex();
const fetchMock = vi.fn();

function setMobile(mobile: boolean) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: mobile,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }) as unknown as MediaQueryList
  );
}

beforeEach(() => {
  window.history.pushState({}, '');
  setMobile(false);
  fetchMock.mockReset().mockImplementation(mockLicenseFetch(index));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function openSoftware(user = userEvent.setup()) {
  render(<AboutPanel />);
  await user.click(await screen.findByRole('button', { name: /同梱 1 件・npm パッケージ 3 件/ }));
  return { user, dialog: await screen.findByRole('dialog', { name: '使っているソフトウェア' }) };
}

describe('AboutPanel（概要）', () => {
  it('版とコミット・ソースコード・ライセンス・無保証・著作権を出す', () => {
    vi.stubEnv('VITE_APP_VERSION', 'v0.1.0');
    vi.stubEnv('VITE_APP_COMMIT', '6a2bbf91');
    render(<AboutPanel />);
    expect(screen.getByText('v0.1.0 · 6a2bbf91')).toBeInTheDocument();
    const source = screen.getByRole('link', { name: /github\.com\/SugarEeny\/texture-archive/ });
    expect(source).toHaveAttribute('href', 'https://github.com/SugarEeny/texture-archive');
    expect(source).toHaveAttribute('target', '_blank');
    expect(screen.getByText('AGPL-3.0-only')).toBeInTheDocument();
    expect(screen.getByText('ロゴと名前はこのライセンスの対象外です')).toBeInTheDocument();
    expect(screen.getByText('このソフトウェアは無保証です。')).toBeInTheDocument();
    expect(screen.getByText('Copyright (C) 2026 Eeny')).toBeInTheDocument();
  });

  it('タグの無いビルドは「開発版」と出す', () => {
    vi.stubEnv('VITE_APP_VERSION', '');
    vi.stubEnv('VITE_APP_COMMIT', '');
    render(<AboutPanel />);
    expect(screen.getByText('開発版')).toBeInTheDocument();
  });

  it('「全文を読む」で AGPL の全文を開く', async () => {
    const user = userEvent.setup();
    render(<AboutPanel />);
    await screen.findByText(/npm パッケージ 3 件/);
    await user.click(screen.getByRole('button', { name: '全文を読む' }));
    const dialog = await screen.findByRole('dialog', { name: 'ライセンス' });
    expect(await within(dialog).findByText('agpl の全文')).toBeInTheDocument();
  });

  it('一覧を読めなければそう伝え、開けないボタンを押させない', async () => {
    fetchMock.mockImplementation(mockLicenseFetch(index, ['index.json']));
    render(<AboutPanel />);
    expect(await screen.findByText('一覧を読み込めませんでした')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /使っているソフトウェア/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: '全文を読む' })).toBeDisabled();
  });
});

describe('使っているソフトウェア', () => {
  it('選ぶまで全文を読まず、選ぶと全文と配布元を出す', async () => {
    const { user, dialog } = await openSoftware();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const row = within(dialog).getByRole('button', { name: /^react/ });
    await user.click(row);
    expect(await within(dialog).findByText('text-react の全文')).toBeInTheDocument();
    expect(row).toHaveAttribute('aria-current', 'true');
    expect(within(dialog).getByRole('link', { name: /配布元/ })).toHaveAttribute(
      'href',
      'https://www.npmjs.com/package/react'
    );
  });

  it('全文が無いものは、その旨と配布元を出す', async () => {
    const { user, dialog } = await openSoftware();
    await user.click(within(dialog).getByRole('button', { name: /^isarray/ }));
    expect(within(dialog).getByText('ライセンスの全文は同梱されていません')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /配布元/ })).toBeInTheDocument();
  });

  it('全文を読めなければ伝える', async () => {
    fetchMock.mockImplementation(mockLicenseFetch(index, ['text-react.txt']));
    const { user, dialog } = await openSoftware();
    await user.click(within(dialog).getByRole('button', { name: /^react/ }));
    expect(await within(dialog).findByText('全文を読み込めませんでした')).toBeInTheDocument();
  });

  it('名前で探せて、当たらなければそう伝える', async () => {
    const { user, dialog } = await openSoftware();
    const search = within(dialog).getByRole('textbox', { name: '名前で検索' });
    await user.type(search, 'hls');
    expect(within(dialog).queryByRole('button', { name: /^react/ })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /^hls\.js/ })).toBeInTheDocument();
    await user.type(search, 'zzz');
    expect(within(dialog).getByText('一致するものがありません')).toBeInTheDocument();
  });

  it('スマホ幅では、戻るで全文 → 一覧 → 閉じるの順に戻る', async () => {
    setMobile(true);
    const { user, dialog } = await openSoftware();
    await user.click(within(dialog).getByRole('button', { name: /^react/ }));
    expect(await within(dialog).findByText('text-react の全文')).toBeInTheDocument();

    act(() => window.history.back());
    await waitFor(() =>
      expect(within(dialog).queryByText('text-react の全文')).not.toBeInTheDocument()
    );
    expect(screen.getByRole('dialog', { name: '使っているソフトウェア' })).toBeInTheDocument();

    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('「一覧」でも一覧へ戻り、探していた言葉は残る', async () => {
    setMobile(true);
    const { user, dialog } = await openSoftware();
    await user.type(within(dialog).getByRole('textbox', { name: '名前で検索' }), 'react');
    await user.click(within(dialog).getByRole('button', { name: /^react/ }));
    await user.click(within(dialog).getByRole('button', { name: '一覧' }));
    expect(within(dialog).getByRole('textbox', { name: '名前で検索' })).toHaveValue('react');
    expect(within(dialog).queryByRole('button', { name: '一覧' })).not.toBeInTheDocument();
  });

  it('PC 幅では、戻る 1 回でモーダルごと閉じる', async () => {
    const { user, dialog } = await openSoftware();
    await user.click(within(dialog).getByRole('button', { name: /^react/ }));
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
