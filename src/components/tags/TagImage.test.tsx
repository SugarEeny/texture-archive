import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TagImage } from './TagImage';

describe('TagImage', () => {
  it('iconPath があれば版付き URL の img を object-contain で出す', () => {
    const { container } = render(
      <TagImage tagId={3} iconPath='tags/3/icon-0123456789ab.png' className='size-7' />
    );
    const img = container.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/api/media/tags/3/icon?v=icon-0123456789ab.png');
    expect(img.className).toContain('object-contain');
  });

  it('iconPath が無ければ img を出さず、プレースホルダーを出す', () => {
    const { container } = render(<TagImage tagId={3} iconPath={null} className='size-7' />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('tag-image-placeholder')).toBeTruthy();
  });

  it('className は枠に当たる', () => {
    render(<TagImage tagId={3} iconPath={null} className='size-18' />);
    expect(screen.getByTestId('tag-image').className).toContain('size-18');
  });

  it('画像の読み込みに失敗したらプレースホルダーへ戻る', () => {
    const { container } = render(<TagImage tagId={3} iconPath='tags/3/icon-0123456789ab.png' />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('tag-image-placeholder')).toBeTruthy();
  });

  it('iconPath が変わったら再び画像を試す', () => {
    const { container, rerender } = render(
      <TagImage tagId={3} iconPath='tags/3/icon-aaaaaaaaaaaa.png' />
    );
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    rerender(<TagImage tagId={3} iconPath='tags/3/icon-bbbbbbbbbbbb.png' />);
    expect(container.querySelector('img')?.getAttribute('src')).toContain('icon-bbbbbbbbbbbb.png');
  });

  it('src を渡すとそれをそのまま出す（編集中のプレビュー）', () => {
    const { container } = render(<TagImage tagId={3} iconPath={null} src='blob:preview-1' />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('blob:preview-1');
  });

  it('src が null なら iconPath があってもプレースホルダー（画像を外した状態）', () => {
    const { container } = render(
      <TagImage tagId={3} iconPath='tags/3/icon-0123456789ab.png' src={null} />
    );
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('tag-image-placeholder')).toBeTruthy();
  });
});
