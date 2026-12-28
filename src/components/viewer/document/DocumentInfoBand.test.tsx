import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DocumentInfoBand } from './DocumentInfoBand';

describe('DocumentInfoBand', () => {
  it('左・中央・右の情報を表示する', () => {
    render(<DocumentInfoBand side='top' left='42 / 340' center='第三章 恋愛' right='12:34' />);
    expect(screen.getByText('42 / 340')).toBeInTheDocument();
    expect(screen.getByText('第三章 恋愛')).toBeInTheDocument();
    expect(screen.getByText('12:34')).toBeInTheDocument();
  });

  it('空の枠は何も描かない（帯自体は残す）', () => {
    const { container } = render(
      <DocumentInfoBand side='bottom' left='' center='第三章' right='' />
    );
    expect(screen.getByText('第三章')).toBeInTheDocument();
    expect(container.querySelectorAll('span')).toHaveLength(1);
  });

  it('3枠とも空でも帯は残る（本文領域を安定させるため）', () => {
    const { container } = render(<DocumentInfoBand side='top' left='' center='' right='' />);
    expect(screen.getByTestId('document-info-top')).toBeInTheDocument();
    expect(container.querySelectorAll('span')).toHaveLength(0);
  });

  // jsdom はレイアウトも env() も評価しないため、クラス名で回帰を防ぐ
  it('画面端（safe-area）から縦横とも同じ 12px の余白を空ける', () => {
    const band = render(<DocumentInfoBand side='top' left='a' center='b' right='c' />)
      .container.firstElementChild as HTMLElement;

    expect(band).toHaveClass(
      'top-[calc(var(--viewer-safe-top)+12px)]',
      'left-[calc(var(--viewer-safe-left)+12px)]',
      'right-[calc(var(--viewer-safe-right)+12px)]'
    );
  });

  it('本文のタップを妨げない', () => {
    const band = render(<DocumentInfoBand side='top' left='a' center='' right='b' />).container
      .firstElementChild as HTMLElement;
    expect(band).toHaveClass('pointer-events-none');
  });

  it('side=bottom は下端に置く', () => {
    const band = render(<DocumentInfoBand side='bottom' left='a' center='' right='b' />).container
      .firstElementChild as HTMLElement;
    expect(band).toHaveClass('bottom-[calc(var(--viewer-safe-bottom)+12px)]');
    expect(band).not.toHaveClass('top-[calc(var(--viewer-safe-top)+12px)]');
  });
});
