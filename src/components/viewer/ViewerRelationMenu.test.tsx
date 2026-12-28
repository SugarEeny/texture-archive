import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import { isDialogKeyEvent } from '../../utils/dialogKeyGuard';
import { ViewerRelationMenu } from './ViewerRelationMenu';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));

const work = {
  id: 20,
  title: '挿絵集',
  thumbnailUrl: null,
  contentTypeId: 'image',
  platformName: null,
  volNumber: null,
  progressPercent: 45,
  isCompleted: false,
  uploadState: null
};
const content = createMockContentDetail({
  relations: [
    { id: 1, role: 'illustration', note: null, work, external: null },
    {
      id: 2,
      role: 'sequel',
      note: null,
      work: null,
      external: { title: '第二話', url: 'https://example.com/2', host: 'example.com' }
    }
  ]
});
const openMenu = () => fireEvent.click(screen.getByRole('button', { name: '関連作品' }));

describe('ViewerRelationMenu', () => {
  it('相手が無ければボタンごと出さない', () => {
    render(<ViewerRelationMenu content={createMockContentDetail({})} />);
    expect(screen.queryByRole('button', { name: '関連作品' })).not.toBeInTheDocument();
  });

  it('所持の作品は履歴に積んでビューアーで開き、メニューを閉じる', () => {
    render(<ViewerRelationMenu content={content} />);
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: /挿絵集/ }));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/20/view');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('未所持は別タブのリンク', () => {
    render(<ViewerRelationMenu content={content} />);
    openMenu();
    const link = screen.getByRole('link', { name: /第二話/ });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('開いている間はビューアーのキー操作が止まり、Esc はメニューを閉じるだけ', () => {
    const onKey = vi.fn((e: KeyboardEvent) => isDialogKeyEvent(e));
    window.addEventListener('keydown', onKey);
    render(<ViewerRelationMenu content={content} />);
    openMenu();

    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(onKey).toHaveLastReturnedWith(true);

    onKey.mockClear();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onKey).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    window.removeEventListener('keydown', onKey);
  });

  it('バーが隠れたら閉じ、戻っても開き直らない', () => {
    const { rerender } = render(<ViewerRelationMenu content={content} />);
    openMenu();
    rerender(<ViewerRelationMenu content={content} visible={false} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rerender(<ViewerRelationMenu content={content} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
