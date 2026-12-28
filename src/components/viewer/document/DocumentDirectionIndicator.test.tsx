import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DocumentDirectionIndicator } from './DocumentDirectionIndicator';

describe('DocumentDirectionIndicator', () => {
  it('visible=true のとき opacity-100 クラスが付く', () => {
    const { container } = render(
      <DocumentDirectionIndicator writingMode='horizontal' pageMode='paged' visible={true} />
    );
    expect(container.querySelector('[class*="opacity-100"]')).toBeTruthy();
  });

  it('visible=false のとき opacity-0 クラスが付く（DOM は残る）', () => {
    const { container } = render(
      <DocumentDirectionIndicator writingMode='horizontal' pageMode='paged' visible={false} />
    );
    expect(container.querySelector('[class*="opacity-0"]')).toBeTruthy();
  });

  it('横書き・ページめくりは「横書き」+ ArrowRight', () => {
    const { container } = render(
      <DocumentDirectionIndicator writingMode='horizontal' pageMode='paged' visible={true} />
    );
    expect(screen.getByText('横書き')).toBeInTheDocument();
    expect(container.querySelector('.lucide-arrow-right')).toBeTruthy();
  });

  it('縦書き・ページめくりは「縦書き」+ ArrowLeft', () => {
    const { container } = render(
      <DocumentDirectionIndicator writingMode='vertical' pageMode='paged' visible={true} />
    );
    expect(screen.getByText('縦書き')).toBeInTheDocument();
    expect(container.querySelector('.lucide-arrow-left')).toBeTruthy();
  });

  it('横書き・スクロールは「縦スクロール」+ ArrowDown', () => {
    const { container } = render(
      <DocumentDirectionIndicator writingMode='horizontal' pageMode='scroll' visible={true} />
    );
    expect(screen.getByText('縦スクロール')).toBeInTheDocument();
    expect(container.querySelector('.lucide-arrow-down')).toBeTruthy();
  });

  it('縦書き・スクロールは「横スクロール」+ ArrowLeft', () => {
    const { container } = render(
      <DocumentDirectionIndicator writingMode='vertical' pageMode='scroll' visible={true} />
    );
    expect(screen.getByText('横スクロール')).toBeInTheDocument();
    expect(container.querySelector('.lucide-arrow-left')).toBeTruthy();
  });
});
