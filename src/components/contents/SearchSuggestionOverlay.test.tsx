import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { SearchSuggestionOverlay } from './SearchSuggestionOverlay';
import type { SearchSuggestions } from '../../services/api';

const emptySuggestions: SearchSuggestions = {
  contents: [],
  publishers: [],
  creators: [],
  series: []
};

const mockSuggestions: SearchSuggestions = {
  contents: [{ id: 1, title: '作品タイトルA', thumbnailUrl: null, contentTypeId: 'manga' }],
  publishers: [{ id: 2, name: 'パブリッシャーB', iconPath: null }],
  creators: [{ id: 3, name: 'クリエイターC', iconPath: null }],
  series: [{ id: 4, name: 'シリーズD' }]
};

function renderOverlay(props: Partial<Parameters<typeof SearchSuggestionOverlay>[0]> = {}) {
  return render(
    <MemoryRouter>
      <SearchSuggestionOverlay
        suggestions={emptySuggestions}
        onContentClick={vi.fn()}
        onPublisherClick={vi.fn()}
        onCreatorClick={vi.fn()}
        onSeriesClick={vi.fn()}
        onClose={vi.fn()}
        {...props}
      />
    </MemoryRouter>
  );
}

describe('SearchSuggestionOverlay', () => {
  it('提案が空の場合は何も表示しない', () => {
    const { container } = renderOverlay({ suggestions: emptySuggestions });
    expect(container.firstChild).toBeNull();
  });

  it('提案がある場合はオーバーレイを表示する', () => {
    renderOverlay({ suggestions: mockSuggestions });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('作品セクションを表示する', () => {
    renderOverlay({ suggestions: mockSuggestions });
    expect(screen.getByText('作品タイトルA')).toBeInTheDocument();
  });

  it('パブリッシャーセクションを表示する', () => {
    renderOverlay({ suggestions: mockSuggestions });
    expect(screen.getByText('パブリッシャーB')).toBeInTheDocument();
  });

  it('クリエイターセクションを表示する', () => {
    renderOverlay({ suggestions: mockSuggestions });
    expect(screen.getByText('クリエイターC')).toBeInTheDocument();
  });

  it('オーバーレイ背景クリックで onClose が呼ばれる', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderOverlay({ suggestions: mockSuggestions, onClose });
    await user.click(screen.getByTestId('overlay-backdrop'));
    expect(onClose).toHaveBeenCalled();
  });

  it('キーボードヒントを表示する', () => {
    renderOverlay({ suggestions: mockSuggestions });
    expect(screen.getByText(/Enter/)).toBeInTheDocument();
  });

  it('excludeRef が渡されると backdrop に clipPath スタイルが設定される', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const ref = { current: el };
    renderOverlay({ suggestions: mockSuggestions, excludeRef: ref });
    expect(screen.getByTestId('overlay-backdrop').style.clipPath).toBeTruthy();
    document.body.removeChild(el);
  });

  it('excludeRef がない場合は backdrop に clipPath スタイルが設定されない', () => {
    renderOverlay({ suggestions: mockSuggestions });
    expect(screen.getByTestId('overlay-backdrop').style.clipPath).toBeFalsy();
  });

  it('excludeRef の要素に角丸がある場合は clipPath にアーク(A)が含まれる', () => {
    const el = document.createElement('div');
    el.style.borderTopLeftRadius = '12px';
    document.body.appendChild(el);
    const ref = { current: el };
    renderOverlay({ suggestions: mockSuggestions, excludeRef: ref });
    expect(screen.getByTestId('overlay-backdrop').style.clipPath).toContain('A');
    document.body.removeChild(el);
  });

  it('excludeRef 自体に角丸がなく子要素に角丸がある場合は clipPath にアーク(A)が含まれる', () => {
    const parent = document.createElement('div');
    const child = document.createElement('div');
    child.style.borderTopLeftRadius = '12px';
    parent.appendChild(child);
    document.body.appendChild(parent);
    const ref = { current: parent };
    renderOverlay({ suggestions: mockSuggestions, excludeRef: ref });
    expect(screen.getByTestId('overlay-backdrop').style.clipPath).toContain('A');
    document.body.removeChild(parent);
  });
});
