import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { resetRowSwipeStoreForTest } from '../../../hooks/rowSwipeOpenStore';
import { NewFileRow } from './NewFileRow';
import { NewFileArchiveGroup } from './NewFileArchiveGroup';

function stubHover(none: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(hover: none)' ? none : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
  );
}

const file = new File(['data'], 'new.jpg', { type: 'image/jpeg' });

beforeEach(() => {
  resetRowSwipeStoreForTest();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('NewFileRow', () => {
  it('PC: 常時表示の X ボタンで onRemove・スワイプ列は無い', () => {
    stubHover(false);
    const onRemove = vi.fn();
    const { container } = render(<NewFileRow file={file} onRemove={onRemove} />);
    expect((container.firstChild as HTMLElement).hasAttribute('data-swipe-row')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '新規ファイルを削除 new.jpg' }));
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it('タッチ: X は出さず、スワイプの削除ボタンで onRemove（警告の枠線は維持）', () => {
    stubHover(true);
    const onRemove = vi.fn();
    const { container } = render(<NewFileRow file={file} onRemove={onRemove} />);
    const row = container.firstChild as HTMLElement;
    expect(row.className).toContain('border-warning');
    expect(screen.queryByRole('button', { name: /新規ファイルを削除/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '削除 new.jpg' }));
    expect(onRemove).toHaveBeenCalledOnce();
  });
});

describe('NewFileArchiveGroup 見出し', () => {
  const props = {
    slotId: 's',
    file: new File(['z'], 'a.zip'),
    fileIndex: 0,
    entries: [],
    isCollapsed: false,
    onToggle: vi.fn()
  };

  it('PC: ホバー用の削除ボタン', () => {
    stubHover(false);
    const onRemove = vi.fn();
    render(<NewFileArchiveGroup {...props} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole('button', { name: '新規ファイルを削除 a.zip' }));
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it('タッチ: スワイプの削除のみ（ホバー用は描かない）', () => {
    stubHover(true);
    const onRemove = vi.fn();
    render(<NewFileArchiveGroup {...props} onRemove={onRemove} />);
    expect(screen.queryByRole('button', { name: /新規ファイルを削除/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '削除 a.zip' }));
    expect(onRemove).toHaveBeenCalledOnce();
  });
});
