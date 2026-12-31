import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SearchInput } from './SearchInput';
import { resetImeGuardForTest } from '@/utils/imeGuard';

describe('SearchInput', () => {
  // IME ガードは document を監視するモジュールレベル状態を持つのでテスト間で持ち越さない
  beforeEach(() => {
    resetImeGuardForTest();
  });

  it('Search ボタンが表示される', () => {
    render(<SearchInput value='' onChange={vi.fn()} onSearch={vi.fn()} />);
    expect(screen.getByRole('button', { name: /検索/ })).toBeInTheDocument();
  });

  it('デフォルト placeholder が表示される', () => {
    render(<SearchInput value='' onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText('キーワードで検索...')).toBeInTheDocument();
  });

  it('カスタム placeholder が表示される', () => {
    render(<SearchInput value='' onChange={vi.fn()} placeholder='設定を検索...' />);
    expect(screen.getByPlaceholderText('設定を検索...')).toBeInTheDocument();
  });

  it('value が input に反映される', () => {
    render(<SearchInput value='テスト' onChange={vi.fn()} />);
    expect(screen.getByRole('textbox')).toHaveValue('テスト');
  });

  it('入力時に onChange が呼ばれる', () => {
    const onChange = vi.fn();
    render(<SearchInput value='' onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '漫画' } });
    expect(onChange).toHaveBeenCalledWith('漫画');
  });

  // 入力するだけで絞り込む欄では、押しても何も起きないボタンになる
  it('onSearch が無ければ、検索はボタンにしない', () => {
    render(<SearchInput value='漫画' onChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /検索/ })).not.toBeInTheDocument();
  });

  it('検索ボタンクリックで onSearch が呼ばれる', () => {
    const onSearch = vi.fn();
    render(<SearchInput value='' onChange={vi.fn()} onSearch={onSearch} />);
    fireEvent.click(screen.getByRole('button', { name: /検索/ }));
    expect(onSearch).toHaveBeenCalled();
  });

  it('value が空の時 × ボタンが表示されない', () => {
    render(<SearchInput value='' onChange={vi.fn()} onClear={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /クリア/ })).not.toBeInTheDocument();
  });

  it('value がある時 × ボタンが表示される', () => {
    render(<SearchInput value='漫画' onChange={vi.fn()} onClear={vi.fn()} />);
    expect(screen.getByRole('button', { name: /クリア/ })).toBeInTheDocument();
  });

  it('× ボタンクリックで onClear が呼ばれる', () => {
    const onClear = vi.fn();
    render(<SearchInput value='漫画' onChange={vi.fn()} onClear={onClear} />);
    fireEvent.click(screen.getByRole('button', { name: /クリア/ }));
    expect(onClear).toHaveBeenCalled();
  });

  it('onClear が無くても、× ボタンで文字を消す', () => {
    const onChange = vi.fn();
    render(<SearchInput value='漫画' onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /クリア/ }));
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('Enter キーで onSearch が呼ばれる', () => {
    const onSearch = vi.fn();
    render(<SearchInput value='' onChange={vi.fn()} onSearch={onSearch} />);
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(onSearch).toHaveBeenCalled();
  });

  it('IME変換中のEnterキーでは onSearch が呼ばれない', () => {
    const onSearch = vi.fn();
    render(<SearchInput value='' onChange={vi.fn()} onSearch={onSearch} />);
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', isComposing: true });
    expect(onSearch).not.toHaveBeenCalled();
  });

  // Safari は compositionend を先に配ってから isComposing=false の Enter を配るため、
  // isComposing だけを見ていると変換確定がそのまま検索送信になってしまう
  it('Safari の変換確定 Enter（compositionEnd 直後）では onSearch が呼ばれない', () => {
    const onSearch = vi.fn();
    render(<SearchInput value='' onChange={vi.fn()} onSearch={onSearch} />);
    const input = screen.getByRole('textbox');
    fireEvent.compositionStart(input);
    fireEvent.compositionEnd(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSearch).not.toHaveBeenCalled();
  });

  // 検索サジェストの候補選択（useOverlayNavigation）は document の capture フェーズで
  // preventDefault して Enter を消費する。preventDefault は伝播を止めないため、
  // bubble フェーズのこのハンドラが検索を送信すると候補への遷移を上書きしてしまう
  it('先行ハンドラが消費済み（defaultPrevented）の Enter では onSearch が呼ばれない', () => {
    const onSearch = vi.fn();
    const consume = (e: KeyboardEvent) => {
      if (e.key === 'Enter') e.preventDefault();
    };
    document.addEventListener('keydown', consume, { capture: true });
    try {
      render(<SearchInput value='' onChange={vi.fn()} onSearch={onSearch} />);
      fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
      expect(onSearch).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', consume, { capture: true });
    }
  });
});
