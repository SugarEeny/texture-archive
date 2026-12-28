import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DocumentFlow } from './DocumentFlow';

const viewport = { width: 400, height: 600 };

describe('DocumentFlow', () => {
  it('横書き: viewport 幅の column を敷き、ページ分 translateX する', () => {
    const { container } = render(
      <DocumentFlow writingMode='horizontal' viewport={viewport} gap={40} page={2}>
        <p>本文</p>
      </DocumentFlow>
    );
    const flow = container.querySelector('[data-document-flow]') as HTMLElement;
    expect(flow.style.columnWidth).toBe('400px');
    expect(flow.style.height).toBe('600px');
    // -2 * (400 + 40)
    expect(flow.style.transform).toBe('translateX(-880px)');
  });

  it('縦書き: vertical-rl で column 高さ = viewport 高さ、ページ分 translateY する', () => {
    const { container } = render(
      <DocumentFlow writingMode='vertical' viewport={viewport} gap={40} page={1}>
        <p>本文</p>
      </DocumentFlow>
    );
    const flow = container.querySelector('[data-document-flow]') as HTMLElement;
    expect(flow.style.writingMode).toBe('vertical-rl');
    expect(flow.style.columnWidth).toBe('600px');
    expect(flow.style.width).toBe('400px');
    // -1 * (600 + 40)
    expect(flow.style.transform).toBe('translateY(-640px)');
  });

  it('クリップ用の外枠は overflow hidden', () => {
    const { container } = render(
      <DocumentFlow writingMode='horizontal' viewport={viewport} gap={40} page={0}>
        <p>本文</p>
      </DocumentFlow>
    );
    expect((container.firstChild as HTMLElement).className).toContain('overflow-hidden');
  });

  // 静止ページ専用（横スライドのめくりは DocumentPageTrack が担うため transition は持たない）
  it('transition は持たない（アニメはトラック側）', () => {
    const { container } = render(
      <DocumentFlow writingMode='horizontal' viewport={viewport} gap={40} page={0}>
        <p>本文</p>
      </DocumentFlow>
    );
    const flow = container.querySelector('[data-document-flow]') as HTMLElement;
    expect(flow.style.transition).toBe('');
  });
});
