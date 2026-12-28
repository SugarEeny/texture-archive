import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ContentSizeList } from './ContentSizeList';
import type { ContentUsage, ContentUsageList } from '../../services/api/storageApi';

function usage(id: number, bytes: number): ContentUsage {
  return {
    id,
    title: `作品${id}`,
    label: null,
    contentTypeId: 'manga',
    bytes,
    ownBytes: bytes,
    variants: [],
    isVariant: false
  };
}

function list(over: Partial<ContentUsageList> = {}): ContentUsageList {
  return { items: [usage(1, 300)], restCount: 0, restBytes: 0, ...over };
}

/** 行がリンクを含むので Router が要る */
function renderList(contents: ContentUsageList) {
  return render(
    <MemoryRouter>
      <ContentSizeList contents={contents} />
    </MemoryRouter>
  );
}

describe('ContentSizeList', () => {
  it('作品が 1 件も無ければその旨を出す', () => {
    renderList(list({ items: [] }));

    expect(screen.getByText('表示できる作品がありません')).toBeInTheDocument();
  });

  it('溢れがあれば見出しに上位何件かと全件数を出す', () => {
    renderList(list({ items: [usage(1, 300), usage(2, 200)], restCount: 41, restBytes: 500 }));

    expect(screen.getByText('上位2件 / 全 43件')).toBeInTheDocument();
  });

  it('溢れが無ければ件数表記を出さない（全件見えているため）', () => {
    renderList(list());

    expect(screen.queryByText(/上位/)).not.toBeInTheDocument();
  });

  it('溢れた分は件数と合計容量を注記で示す', () => {
    renderList(list({ restCount: 41, restBytes: 2048 }));

    expect(screen.getByText('ほか 41件（2.0 KB）')).toBeInTheDocument();
  });

  it('溢れが無ければ注記を出さない', () => {
    renderList(list());

    expect(screen.queryByText(/^ほか /)).not.toBeInTheDocument();
  });
});
