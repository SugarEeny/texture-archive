import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DocChunk } from '../../../utils/document/chunking';
import type { DocBlock } from '../../../utils/document/documentModel';
import { DocumentChunkBlocks } from './DocumentChunkBlocks';

const blocks: DocBlock[] = [0, 1, 2, 3].map(i => ({
  type: 'paragraph',
  offset: i * 10,
  text: `段落${i}`,
  rubies: [],
  decorations: []
}));

/** ブロック 1〜2 だけを含むチャンク */
const chunk: DocChunk = { blockStart: 1, blockEnd: 3, startOffset: 10, endOffset: 30 };

function renderChunk() {
  const { container } = render(
    <DocumentChunkBlocks
      index={2}
      chunk={chunk}
      blocks={blocks}
      showRuby
      imageUrls={new Map()}
    />
  );
  return container;
}

/** 大見出し1個だけを含むチャンク（フルページ見出しの転送確認用） */
const headingBlocks: DocBlock[] = [
  { type: 'heading', level: 1, offset: 0, text: '第一章', rubies: [], decorations: [], fullPage: true }
];

describe('DocumentChunkBlocks', () => {
  it('チャンク index を data 属性で公開する（スクロール実測がこれを読む）', () => {
    expect(renderChunk().querySelector('[data-doc-chunk="2"]')).not.toBeNull();
  });

  it('チャンクの範囲のブロックだけを描画する', () => {
    renderChunk();
    expect(screen.getByText('段落1')).toBeInTheDocument();
    expect(screen.getByText('段落2')).toBeInTheDocument();
    expect(screen.queryByText('段落0')).not.toBeInTheDocument();
    expect(screen.queryByText('段落3')).not.toBeInTheDocument();
  });

  it('ブロックのオフセットを保つ（DOM↔文字オフセット変換の契約）', () => {
    const container = renderChunk();
    expect(container.querySelector('[data-doc-offset="10"]')).not.toBeNull();
    expect(container.querySelector('[data-doc-offset="20"]')).not.toBeNull();
  });

  // 挿絵の上限（imageMaxBlockSize）と違い、大見出しは連続スクロールでも1画面分を占有する
  it('pageBlockSize を本文へ転送する', () => {
    const { container } = render(
      <DocumentChunkBlocks
        index={0}
        chunk={{ blockStart: 0, blockEnd: 1, startOffset: 0, endOffset: 4 }}
        blocks={headingBlocks}
        showRuby
        imageUrls={new Map()}
        pageBlockSize={800}
      />
    );
    expect(container.querySelector('h2')!.style.blockSize).toBe('800px');
  });
});
