import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PlatformDomainsPanel } from './PlatformDomainsPanel';
import { usePlatformDomains } from '@/hooks/usePlatformDomains';

/** パネルはダイアログが持つ状態を描くだけなので、テストからも実際の使われ方どおりフックを通す */
function Harness({ initial }: { initial?: string[] }) {
  const state = usePlatformDomains(initial);
  return <PlatformDomainsPanel state={state} />;
}

function input() {
  return screen.getByLabelText('ドメインを追加');
}

describe('PlatformDomainsPanel', () => {
  it('ドメインが無ければチップを出さない', () => {
    render(<Harness />);
    expect(screen.queryByRole('button', { name: /を削除/ })).not.toBeInTheDocument();
  });

  it('既存のドメインがチップで初期表示される', () => {
    render(<Harness initial={['example.com', 'example.net']} />);
    expect(screen.getByText('example.com')).toBeInTheDocument();
    expect(screen.getByText('example.net')).toBeInTheDocument();
  });

  it('入力して Enter でチップが増え、入力欄が空になる', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'example.com{Enter}');
    expect(screen.getByText('example.com')).toBeInTheDocument();
    expect(input()).toHaveValue('');
  });

  it('Enter を押すまではチップにならない', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'example.com');
    expect(screen.queryByRole('button', { name: /を削除/ })).not.toBeInTheDocument();
  });

  it('URL を丸ごと貼ってもホスト名のチップになる', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'https://example.org/shop?a=1{Enter}');
    expect(screen.getByText('example.org')).toBeInTheDocument();
  });

  it('同じドメインは重複して増えない', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['example.com']} />);
    await user.type(input(), 'https://example.com/a{Enter}');
    expect(screen.getAllByText('example.com')).toHaveLength(1);
  });

  it('✕ でチップを削除できる', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['example.com', 'example.net']} />);
    await user.click(screen.getByRole('button', { name: 'example.com を削除' }));
    expect(screen.queryByText('example.com')).not.toBeInTheDocument();
    expect(screen.getByText('example.net')).toBeInTheDocument();
  });

  it('解釈できない入力はチップにせずエラーを出す', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'ex ample.com');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.type(input(), '{Enter}');
    expect(screen.queryByRole('button', { name: /を削除/ })).not.toBeInTheDocument();
  });

  it('入力が空のあいだはエラーを出さない', () => {
    render(<Harness />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('人ごとのページを貼ると広げる案を出し、押すと置き換わって案は消える', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'https://creator-a.example.net/posts{Enter}');
    await user.click(screen.getByRole('button', { name: 'example.net に広げる' }));
    expect(screen.getByRole('button', { name: 'example.net を削除' })).toBeInTheDocument();
    expect(screen.queryByText('creator-a.example.net')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /に広げる/ })).not.toBeInTheDocument();
  });

  it('登録済みのドメインにも広げる案を出す。広げる必要が無ければ出さない', () => {
    const { unmount } = render(<Harness initial={['creator-a.example.net']} />);
    expect(screen.getByRole('button', { name: 'example.net に広げる' })).toBeInTheDocument();
    unmount();
    render(<Harness initial={['example.com', 'www.example.org']} />);
    expect(screen.queryByRole('button', { name: /に広げる/ })).not.toBeInTheDocument();
  });
});
