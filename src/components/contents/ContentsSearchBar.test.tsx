import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ContentsSearchBar } from './ContentsSearchBar';
import { resetImeGuardForTest } from '../../utils/imeGuard';
import type { SearchSuggestions } from '../../services/api';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

const emptySuggestions: SearchSuggestions = {
  contents: [],
  publishers: [],
  creators: [],
  series: []
};
let mockSuggestions: SearchSuggestions = emptySuggestions;

vi.mock('../../hooks/useSearchSuggestions', () => ({
  useSearchSuggestions: () => ({ suggestions: mockSuggestions, isLoading: false })
}));

const defaultProps = {
  searchValue: '',
  onSearchChange: vi.fn()
};

beforeEach(() => {
  vi.clearAllMocks();
  mockSuggestions = emptySuggestions;
  // IME ガードは document を監視するモジュールレベル状態を持つのでテスト間で持ち越さない
  resetImeGuardForTest();
});

describe('ContentsSearchBar', () => {
  it('検索 input が表示される', () => {
    render(<ContentsSearchBar {...defaultProps} />);
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  // フィルター / 並び替えのボタンは 2026-08 に統合ドロワーの1ボタンへ集約し、
  // その配置は呼び出し側（ContentsPageHeader）が children で差し込む
  it('children に渡した操作系を検索欄の隣に描画する', () => {
    render(
      <ContentsSearchBar {...defaultProps}>
        <button type='button'>表示・絞り込み</button>
      </ContentsSearchBar>
    );
    expect(screen.getByRole('button', { name: '表示・絞り込み' })).toBeInTheDocument();
  });

  it('サジェストがある場合、input フォーカスでドロップダウンが表示される', () => {
    mockSuggestions = {
      contents: [{ id: 1, title: '漫画A', thumbnailUrl: null, contentTypeId: 'manga' }],
      publishers: [],
      creators: [],
      series: []
    };
    render(<ContentsSearchBar {...defaultProps} searchValue='漫' />);
    fireEvent.focus(screen.getByRole('textbox'));
    expect(screen.getByText('漫画A')).toBeInTheDocument();
  });

  it('サジェストがない場合、ドロップダウンが表示されない', () => {
    render(<ContentsSearchBar {...defaultProps} searchValue='漫' />);
    fireEvent.focus(screen.getByRole('textbox'));
    expect(screen.queryByText('作品')).not.toBeInTheDocument();
  });

  it('作品クリックで /contents/:id に navigate する', () => {
    mockSuggestions = {
      contents: [{ id: 1, title: '漫画A', thumbnailUrl: null, contentTypeId: 'manga' }],
      publishers: [],
      creators: [],
      series: []
    };
    render(<ContentsSearchBar {...defaultProps} searchValue='漫' />);
    fireEvent.focus(screen.getByRole('textbox'));
    fireEvent.click(screen.getByText('漫画A'));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1');
  });

  it('パブリッシャークリックで /publishers/:id に navigate する', () => {
    mockSuggestions = {
      contents: [],
      publishers: [{ id: 10, name: '出版社A', iconPath: null }],
      creators: [],
      series: []
    };
    render(<ContentsSearchBar {...defaultProps} searchValue='出版' />);
    fireEvent.focus(screen.getByRole('textbox'));
    fireEvent.click(screen.getByText('出版社A'));
    expect(mockNavigate).toHaveBeenCalledWith('/publishers/10');
  });

  it('クリエイタークリックで /creators/:id に navigate する', () => {
    mockSuggestions = {
      contents: [],
      publishers: [],
      creators: [{ id: 20, name: 'クリエイターA', iconPath: null }],
      series: []
    };
    render(<ContentsSearchBar {...defaultProps} searchValue='クリ' />);
    fireEvent.focus(screen.getByRole('textbox'));
    fireEvent.click(screen.getByText('クリエイターA'));
    expect(mockNavigate).toHaveBeenCalledWith('/creators/20');
  });

  it('× ボタンクリックで onSearchChange が空文字で呼ばれる', () => {
    const onSearchChange = vi.fn();
    render(
      <ContentsSearchBar {...defaultProps} searchValue='漫画' onSearchChange={onSearchChange} />
    );
    fireEvent.click(screen.getByRole('button', { name: /クリア/ }));
    expect(onSearchChange).toHaveBeenCalledWith('');
  });

  // 候補のクリアは 300ms のデバウンスに乗るようになったため（Safari の変換確定対策）、
  // 明示的なクリア操作はオーバーレイ側を即座に閉じて待たせない
  it('× ボタンでサジェストが即座に閉じる', () => {
    mockSuggestions = {
      contents: [{ id: 1, title: '漫画A', thumbnailUrl: null, contentTypeId: 'manga' }],
      publishers: [],
      creators: [],
      series: []
    };
    render(<ContentsSearchBar {...defaultProps} searchValue='漫' />);
    fireEvent.focus(screen.getByRole('textbox'));
    expect(screen.getByText('漫画A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /クリア/ }));
    expect(screen.queryByText('漫画A')).not.toBeInTheDocument();
  });

  it('テキスト入力時は onSearchChange が呼ばれない', () => {
    const onSearchChange = vi.fn();
    render(<ContentsSearchBar {...defaultProps} onSearchChange={onSearchChange} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '漫画' } });
    expect(onSearchChange).not.toHaveBeenCalled();
  });

  it('検索ボタンクリックで入力値が onSearchChange に渡される', () => {
    const onSearchChange = vi.fn();
    render(<ContentsSearchBar {...defaultProps} onSearchChange={onSearchChange} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '漫画' } });
    fireEvent.click(screen.getByRole('button', { name: '検索' }));
    expect(onSearchChange).toHaveBeenCalledWith('漫画');
  });

  it('Enter キーで入力値が onSearchChange に渡される', () => {
    const onSearchChange = vi.fn();
    render(<ContentsSearchBar {...defaultProps} onSearchChange={onSearchChange} />);
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: '漫画' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSearchChange).toHaveBeenCalledWith('漫画');
  });

  // Enter / Escape で閉じても input はフォーカスを保持したままなので focus イベントは
  // 二度と発火しない。クリックと入力再開を明示的な再表示の合図として扱う
  it('Enter で閉じたあと検索欄をクリックすると候補が再表示される', () => {
    mockSuggestions = {
      contents: [{ id: 1, title: '漫画A', thumbnailUrl: null, contentTypeId: 'manga' }],
      publishers: [],
      creators: [],
      series: []
    };
    render(<ContentsSearchBar {...defaultProps} searchValue='漫' />);
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.queryByText('漫画A')).not.toBeInTheDocument();
    fireEvent.click(input);
    expect(screen.getByText('漫画A')).toBeInTheDocument();
  });

  it('Escape で閉じたあと文字を打ち足すと候補が再表示される', () => {
    mockSuggestions = {
      contents: [{ id: 1, title: '漫画A', thumbnailUrl: null, contentTypeId: 'manga' }],
      publishers: [],
      creators: [],
      series: []
    };
    render(<ContentsSearchBar {...defaultProps} searchValue='漫' />);
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByText('漫画A')).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: '漫画' } });
    expect(screen.getByText('漫画A')).toBeInTheDocument();
  });

  it('ArrowDown でサジェスト最初の作品アイテムがハイライトされる', () => {
    mockSuggestions = {
      contents: [{ id: 1, title: '漫画A', thumbnailUrl: null, contentTypeId: 'manga' }],
      publishers: [],
      creators: [],
      series: []
    };
    render(<ContentsSearchBar {...defaultProps} searchValue='漫' />);
    fireEvent.focus(screen.getByRole('textbox'));
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    const button = screen.getByRole('button', { name: /漫画A/ });
    expect(button.classList.contains('bg-accent')).toBe(true);
  });

  it('サジェスト表示中に作品未選択でEnterするとオーバーレイが閉じる', () => {
    mockSuggestions = {
      contents: [{ id: 1, title: '漫画A', thumbnailUrl: null, contentTypeId: 'manga' }],
      publishers: [],
      creators: [],
      series: []
    };
    render(<ContentsSearchBar {...defaultProps} searchValue='漫' />);
    fireEvent.focus(screen.getByRole('textbox'));
    expect(screen.getByText('漫画A')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(screen.queryByText('漫画A')).not.toBeInTheDocument();
  });

  // キーイベントは document ではなく input を target に発火する。
  // document を target にすると React ルートコンテナ配下を通らず SearchInput の
  // onKeyDown が呼ばれないため、実ブラウザで起きていた「候補選択の Enter が
  // 検索送信も同時に走らせて後勝ちする」不具合を再現できない
  it('ArrowDown 後 Enter でコンテンツに navigate し、検索送信はされない', () => {
    const onSearchChange = vi.fn();
    mockSuggestions = {
      contents: [{ id: 1, title: '漫画A', thumbnailUrl: null, contentTypeId: 'manga' }],
      publishers: [],
      creators: [],
      series: []
    };
    render(
      <ContentsSearchBar {...defaultProps} searchValue='漫' onSearchChange={onSearchChange} />
    );
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockNavigate).toHaveBeenCalledWith('/contents/1');
    expect(onSearchChange).not.toHaveBeenCalled();
  });

  it('ArrowDown 後 Enter でシリーズに navigate し、検索送信はされない', () => {
    const onSearchChange = vi.fn();
    mockSuggestions = {
      contents: [],
      publishers: [],
      creators: [],
      series: [{ id: 30, name: 'シリーズA' }]
    };
    render(
      <ContentsSearchBar {...defaultProps} searchValue='シリ' onSearchChange={onSearchChange} />
    );
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockNavigate).toHaveBeenCalledWith('/series/30');
    expect(onSearchChange).not.toHaveBeenCalled();
  });

  // Safari は compositionend を先に配ってから isComposing=false の Enter を配るため、
  // 日本語変換の確定がそのまま検索実行になっていた
  it('変換確定の Enter では検索送信されずサジェストも閉じない', () => {
    const onSearchChange = vi.fn();
    mockSuggestions = {
      contents: [{ id: 1, title: '漫画A', thumbnailUrl: null, contentTypeId: 'manga' }],
      publishers: [],
      creators: [],
      series: []
    };
    render(
      <ContentsSearchBar {...defaultProps} searchValue='漫' onSearchChange={onSearchChange} />
    );
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    fireEvent.compositionStart(input);
    fireEvent.compositionEnd(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSearchChange).not.toHaveBeenCalled();
    expect(screen.getByText('漫画A')).toBeInTheDocument();
  });

  it('ブラウザ非アクティブ時はオーバーレイが閉じない', async () => {
    mockSuggestions = {
      contents: [{ id: 1, title: '漫画A', thumbnailUrl: null, contentTypeId: 'manga' }],
      publishers: [],
      creators: [],
      series: []
    };
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    render(<ContentsSearchBar {...defaultProps} searchValue='漫' />);
    fireEvent.focus(screen.getByRole('textbox'));
    expect(screen.getByText('漫画A')).toBeInTheDocument();
    fireEvent.blur(screen.getByRole('textbox'));
    // hasFocus()=false なのでオーバーレイは閉じない（150ms タイムアウト後も表示）
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.getByText('漫画A')).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
