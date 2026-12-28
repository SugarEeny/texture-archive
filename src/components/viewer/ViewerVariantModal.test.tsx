import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerVariantModal } from './ViewerVariantModal';
import type { ResolvedVariantMember } from '../../utils/variantDisplay';

const makeMembers = (overrides: Partial<ResolvedVariantMember>[] = []): ResolvedVariantMember[] => [
  {
    id: 1,
    title: '本体',
    label: null,
    contentTypeId: 'manga',
    thumbnailUrl: null,
    isMain: true,
    displayLabel: 'main',
    isActive: true,
    isViewerSupported: true
  },
  ...overrides.map((o, i) => ({
    id: 10 + i,
    title: `バリアント${i + 1}`,
    label: null,
    contentTypeId: 'manga',
    thumbnailUrl: null,
    isMain: false,
    displayLabel: `variant${i + 1}`,
    isActive: false,
    isViewerSupported: true,
    ...o
  }))
];

describe('ViewerVariantModal', () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    members: makeMembers([{}]),
    onSelect: vi.fn()
  };

  it('open=true のとき各メンバーの displayLabel が表示される', () => {
    render(<ViewerVariantModal {...defaultProps} />);
    expect(screen.getByText('main')).toBeInTheDocument();
    expect(screen.getByText('variant1')).toBeInTheDocument();
  });

  it('isActive なメンバーに現在表示中マーカーが付く', () => {
    render(<ViewerVariantModal {...defaultProps} />);
    expect(screen.getByTestId('variant-active-marker')).toBeInTheDocument();
  });

  it('isViewerSupported=true のメンバーをクリックすると onSelect が呼ばれる', () => {
    const onSelect = vi.fn();
    render(<ViewerVariantModal {...defaultProps} onSelect={onSelect} />);
    fireEvent.click(screen.getByText('variant1'));
    expect(onSelect).toHaveBeenCalledWith(10);
  });

  it('thumbnailUrl が無いメンバーは種別プレースホルダーを表示する', () => {
    render(<ViewerVariantModal {...defaultProps} />);
    expect(screen.getAllByRole('img', { name: '画像' })).toHaveLength(2);
  });

  it('isViewerSupported=false のメンバーはグレーアウトされクリックしても onSelect が呼ばれない', () => {
    const onSelect = vi.fn();
    const members = makeMembers([{ contentTypeId: 'novel', isViewerSupported: false }]);
    render(<ViewerVariantModal {...defaultProps} members={members} onSelect={onSelect} />);
    const unsupportedItem = screen.getByTestId('variant-item-10');
    expect(unsupportedItem).toHaveClass('opacity-40');
    fireEvent.click(unsupportedItem);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('isActive なメンバーをクリックしてもモーダルが閉じられるだけで onSelect は呼ばれない', () => {
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <ViewerVariantModal {...defaultProps} onSelect={onSelect} onOpenChange={onOpenChange} />
    );
    fireEvent.click(screen.getByText('main'));
    expect(onSelect).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('open=false のときコンテンツが表示されない', () => {
    render(<ViewerVariantModal {...defaultProps} open={false} />);
    expect(screen.queryByText('main')).not.toBeInTheDocument();
  });

  it('isViewerSupported=true のメンバー選択時は onOpenChange(false) を呼ばない（クローズは親委譲）', () => {
    const onOpenChange = vi.fn();
    const onSelect = vi.fn();
    render(
      <ViewerVariantModal {...defaultProps} onOpenChange={onOpenChange} onSelect={onSelect} />
    );
    fireEvent.click(screen.getByText('variant1'));
    expect(onSelect).toHaveBeenCalledWith(10);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('ヘッダーの X ボタンクリックで onOpenChange(false) が呼ばれる', () => {
    const onOpenChange = vi.fn();
    render(<ViewerVariantModal {...defaultProps} onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByTitle('閉じる'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('モーダルタイトルが「バリアント」', () => {
    render(<ViewerVariantModal {...defaultProps} />);
    expect(screen.getByText('バリアント')).toBeInTheDocument();
  });

  it('グリッドコンテナに grid-cols-2 が付与される', () => {
    render(<ViewerVariantModal {...defaultProps} />);
    const grid = screen.getByTestId('variant-grid');
    expect(grid.className).toContain('grid-cols-2');
  });
});
