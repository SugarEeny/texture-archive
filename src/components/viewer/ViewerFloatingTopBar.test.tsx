import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerFloatingTopBar } from './ViewerFloatingTopBar';

const defaultProps = {
  title: 'テストタイトル',
  visible: true,
  onClose: vi.fn(),
  onOpenSettings: vi.fn()
};

describe('ViewerFloatingTopBar', () => {
  it('visible=true のとき pointer-events-auto クラスが付く', () => {
    const { container } = render(<ViewerFloatingTopBar {...defaultProps} visible />);
    expect(container.firstChild).toHaveClass('pointer-events-auto');
  });

  it('visible=false のとき pointer-events-none クラスが付く', () => {
    const { container } = render(<ViewerFloatingTopBar {...defaultProps} visible={false} />);
    expect(container.firstChild).toHaveClass('pointer-events-none');
  });

  it('title が表示される', () => {
    render(<ViewerFloatingTopBar {...defaultProps} />);
    expect(screen.getByText('テストタイトル')).toBeInTheDocument();
  });

  it('subtitle が指定されたとき表示される', () => {
    render(<ViewerFloatingTopBar {...defaultProps} subtitle='著者名' />);
    expect(screen.getByText('著者名')).toBeInTheDocument();
  });

  it('subtitle が undefined のとき subtitle 要素が存在しない', () => {
    render(<ViewerFloatingTopBar {...defaultProps} subtitle={undefined} />);
    expect(screen.queryByTestId('top-bar-subtitle')).not.toBeInTheDocument();
  });

  it('閉じるボタンクリックで onClose が呼ばれる', () => {
    const onClose = vi.fn();
    render(<ViewerFloatingTopBar {...defaultProps} onClose={onClose} />);
    fireEvent.click(screen.getByTitle('閉じる'));
    expect(onClose).toHaveBeenCalled();
  });

  it('設定ボタンクリックで onOpenSettings が呼ばれる', () => {
    const onOpenSettings = vi.fn();
    render(<ViewerFloatingTopBar {...defaultProps} onOpenSettings={onOpenSettings} />);
    fireEvent.click(screen.getByTitle('設定'));
    expect(onOpenSettings).toHaveBeenCalled();
  });

  describe('compact モード', () => {
    it('compact 未指定のとき w-[calc(100%-2rem)] クラスが付く', () => {
      const { container } = render(<ViewerFloatingTopBar {...defaultProps} />);
      expect(container.firstChild).toHaveClass('w-[calc(100%-2rem)]');
    });

    it('compact=true のとき style.width が設定され幅クラスは使われない', () => {
      const { container } = render(<ViewerFloatingTopBar {...defaultProps} compact />);
      const el = container.firstChild as HTMLElement;
      // FLOATING_COMPACT_WIDTH を inline style で適用（JSDOM は max() の引数を変換するため toBeTruthy で検証）
      expect(el.style.width).toBeTruthy();
      // 旧 Tailwind 幅クラスは消えている
      expect(el).not.toHaveClass('w-[calc(100%-1rem)]');
    });

    it('compact=true のとき style.top が設定される（FLOATING_COMPACT_EDGE_GAP）', () => {
      const { container } = render(<ViewerFloatingTopBar {...defaultProps} compact />);
      const el = container.firstChild as HTMLElement;
      // FLOATING_COMPACT_EDGE_GAP を inline style で適用（JSDOM は max() の引数を変換するため toBeTruthy で検証）
      expect(el.style.top).toBeTruthy();
    });

    it('compact 未指定のとき style.top は設定されない', () => {
      const { container } = render(<ViewerFloatingTopBar {...defaultProps} />);
      const el = container.firstChild as HTMLElement;
      expect(el.style.top).toBeFalsy();
    });

    it('compact 未指定のとき top に viewer-safe-top を含む位置クラスが付く', () => {
      const { container } = render(<ViewerFloatingTopBar {...defaultProps} />);
      expect(container.firstChild).toHaveClass('top-[calc(1.5rem+var(--viewer-safe-top))]');
      expect(container.firstChild).not.toHaveClass('top-6');
    });
  });

  describe('バリアント切り替えUI', () => {
    it('onOpenVariants が未指定ならタイトルはボタンではなくテキスト表示', () => {
      render(<ViewerFloatingTopBar {...defaultProps} />);
      expect(screen.queryByTitle('バリアント切り替え')).not.toBeInTheDocument();
      expect(screen.getByText('テストタイトル')).toBeInTheDocument();
    });

    it('onOpenVariants が指定されるとタイトルがボタン化される', () => {
      const onOpenVariants = vi.fn();
      render(<ViewerFloatingTopBar {...defaultProps} onOpenVariants={onOpenVariants} />);
      expect(screen.getByTitle('バリアント切り替え')).toBeInTheDocument();
    });

    it('onOpenVariants タップで呼び出される', () => {
      const onOpenVariants = vi.fn();
      render(<ViewerFloatingTopBar {...defaultProps} onOpenVariants={onOpenVariants} />);
      fireEvent.click(screen.getByTitle('バリアント切り替え'));
      expect(onOpenVariants).toHaveBeenCalled();
    });

    it('variantLabel が指定されると "タイトル - ラベル" と表示される', () => {
      render(
        <ViewerFloatingTopBar {...defaultProps} variantLabel='修正版' onOpenVariants={vi.fn()} />
      );
      expect(screen.getByText('テストタイトル - 修正版')).toBeInTheDocument();
    });

    it('variantLabel 無しで onOpenVariants 有りはタイトルのみ表示（suffixなし）', () => {
      render(<ViewerFloatingTopBar {...defaultProps} onOpenVariants={vi.fn()} />);
      expect(screen.getByText('テストタイトル')).toBeInTheDocument();
      expect(screen.queryByText(/テストタイトル -/)).not.toBeInTheDocument();
    });

    it('サブタイトル領域のクリックでも onOpenVariants が呼ばれる', () => {
      const onOpenVariants = vi.fn();
      render(
        <ViewerFloatingTopBar {...defaultProps} subtitle='著者名' onOpenVariants={onOpenVariants} />
      );
      fireEvent.click(screen.getByText('著者名'));
      expect(onOpenVariants).toHaveBeenCalled();
    });
  });
});
