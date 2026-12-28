import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/services/api', () => ({
  api: { getTagIconCandidates: vi.fn().mockResolvedValue({ total: 0, items: [] }) }
}));

import { TagImageField } from './TagImageField';
import type { TagImagePickApi } from '@/hooks/useTagImagePick';

function makePick(over: Partial<TagImagePickApi> = {}): TagImagePickApi {
  return {
    displayUrl: null,
    isDirty: false,
    error: null,
    change: undefined,
    selectFile: vi.fn(),
    selectContent: vi.fn(),
    clear: vi.fn(),
    reset: vi.fn(),
    ...over
  };
}

function setup(over: Partial<TagImagePickApi> = {}) {
  const pick = makePick(over);
  const { container } = render(<TagImageField tagId={3} tagName='水着' pick={pick} />);
  return { pick, container };
}

beforeEach(() => vi.clearAllMocks());

describe('TagImageField', () => {
  it('画像なしは Tag のプレースホルダーを出し、「画像を外す」は出さない', () => {
    setup();
    expect(screen.getByTestId('tag-image-placeholder')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ファイルを選ぶ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '作品から選ぶ' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '画像を外す' })).toBeNull();
  });

  it('displayUrl があればプレビューに出し、「画像を外す」で clear を呼ぶ', () => {
    const { pick, container } = setup({ displayUrl: '/api/media/tags/3/icon?v=a.png' });
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/api/media/tags/3/icon?v=a.png'
    );
    fireEvent.click(screen.getByRole('button', { name: '画像を外す' }));
    expect(pick.clear).toHaveBeenCalled();
  });

  it('プレビュー枠は 72px 正方形。未変更は通常の枠、変更ありは warning の枠', () => {
    const { unmount } = render(<TagImageField tagId={3} tagName='水着' pick={makePick()} />);
    expect(screen.getByTestId('tag-image').className).toContain('size-18');
    expect(screen.getByTestId('tag-image').className).not.toContain('border-warning');
    unmount();
    render(<TagImageField tagId={3} tagName='水着' pick={makePick({ isDirty: true })} />);
    expect(screen.getByTestId('tag-image').className).toContain('border-warning');
  });

  it('隠し file input は 5 形式の accept を持ち、選んだファイルを selectFile へ渡す', () => {
    const { pick, container } = setup();
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    expect(input.accept).toContain('image/svg+xml');
    expect(input.accept).toContain('image/gif');
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(pick.selectFile).toHaveBeenCalledWith(file);
  });

  it('「ファイルを選ぶ」で file input をクリックする', () => {
    const { container } = setup();
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    const click = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByRole('button', { name: 'ファイルを選ぶ' }));
    expect(click).toHaveBeenCalled();
  });

  it('error を表示する', () => {
    setup({ error: '対応していない画像形式です' });
    expect(screen.getByText('対応していない画像形式です')).toBeInTheDocument();
  });

  it('「作品から選ぶ」でモーダルが開く', async () => {
    setup();
    expect(screen.queryByText('このタグの作品から選ぶ')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '作品から選ぶ' }));
    expect(await screen.findByText('このタグの作品から選ぶ')).toBeInTheDocument();
  });
});
