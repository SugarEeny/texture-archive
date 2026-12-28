import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AliasChipPanel } from './AliasChipPanel';
import { useAliasChips } from '@/hooks/useAliasChips';
import { resetImeGuardForTest } from '@/utils/imeGuard';

/** パネルはダイアログが持つ状態を描くだけなので、テストからも実際の使われ方どおりフックを通す */
function Harness({ initial, hint }: { initial?: string[]; hint?: string }) {
  const state = useAliasChips(initial);
  return <AliasChipPanel state={state} hint={hint} />;
}

function input() {
  return screen.getByLabelText('別名を追加');
}

describe('AliasChipPanel', () => {
  // IME ガードは document を監視するモジュールレベル状態を持つのでテスト間で持ち越さない
  beforeEach(() => {
    resetImeGuardForTest();
  });

  it('別名が無ければチップを出さない', () => {
    render(<Harness />);
    expect(screen.queryByRole('button', { name: /を削除/ })).not.toBeInTheDocument();
  });

  it('既存の別名がチップで初期表示される', () => {
    render(<Harness initial={['さとうたろう', 'さとー']} />);
    expect(screen.getByText('さとうたろう')).toBeInTheDocument();
    expect(screen.getByText('さとー')).toBeInTheDocument();
  });

  it('入力して Enter でチップが増え、入力欄が空になる', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'さとうたろう{Enter}');
    expect(screen.getByText('さとうたろう')).toBeInTheDocument();
    expect(input()).toHaveValue('');
  });

  it('Enter を押すまではチップにならない', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'さとうたろう');
    expect(screen.queryByRole('button', { name: /を削除/ })).not.toBeInTheDocument();
  });

  it('同じ別名は重複して増えない', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['さとうたろう']} />);
    await user.type(input(), 'さとうたろう{Enter}');
    expect(screen.getAllByText('さとうたろう')).toHaveLength(1);
  });

  it('✕ でチップを削除できる', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['さとうたろう', 'さとー']} />);
    await user.click(screen.getByRole('button', { name: 'さとうたろう を削除' }));
    expect(screen.queryByText('さとうたろう')).not.toBeInTheDocument();
    expect(screen.getByText('さとー')).toBeInTheDocument();
  });

  it('IME 変換中の Enter ではチップにならない', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'さとう');
    fireEvent.keyDown(input(), { key: 'Enter', isComposing: true });
    expect(screen.queryByRole('button', { name: /を削除/ })).not.toBeInTheDocument();
  });

  // Safari は compositionend を先に配ってから isComposing=false の Enter を配るので、
  // isComposing だけを見ていると変換確定の Enter でチップが増えてしまう
  it('Safari の変換確定 Enter（compositionEnd 直後）でもチップにならない', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(input(), 'さとう');
    fireEvent.compositionStart(input());
    fireEvent.compositionEnd(input());
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(screen.queryByRole('button', { name: /を削除/ })).not.toBeInTheDocument();
  });

  it('hint 省略時はタグ向けの既定文言が表示される', () => {
    render(<Harness />);
    expect(
      screen.getByText('登録した別名で入力・検索しても、このタグとして解決されます')
    ).toBeInTheDocument();
  });

  it('hint を渡すと説明文が差し替わる', () => {
    render(<Harness hint='登録した別名で入力・検索しても、このクリエイターとして解決されます' />);
    expect(
      screen.getByText('登録した別名で入力・検索しても、このクリエイターとして解決されます')
    ).toBeInTheDocument();
    expect(
      screen.queryByText('登録した別名で入力・検索しても、このタグとして解決されます')
    ).not.toBeInTheDocument();
  });
});
