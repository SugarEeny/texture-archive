import { render, screen, act } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ContentSelectionProvider } from './ContentSelectionProvider';
import { useContentSelectionCtx } from './ContentSelectionContext';

function SelectionDisplay() {
  const { selectionMode, selectedCount, addToSelection, clearSelection } = useContentSelectionCtx();
  return (
    <div>
      <span data-testid='mode'>{selectionMode ? 'active' : 'inactive'}</span>
      <span data-testid='count'>{selectedCount}</span>
      <button onClick={() => addToSelection('id-1')}>select</button>
      <button onClick={clearSelection}>clear</button>
    </div>
  );
}

describe('ContentSelectionContext', () => {
  it('初期状態は selectionMode=false, selectedCount=0', () => {
    render(
      <ContentSelectionProvider>
        <SelectionDisplay />
      </ContentSelectionProvider>
    );
    expect(screen.getByTestId('mode').textContent).toBe('inactive');
    expect(screen.getByTestId('count').textContent).toBe('0');
  });

  it('addToSelection で selectionMode が true になる', () => {
    render(
      <ContentSelectionProvider>
        <SelectionDisplay />
      </ContentSelectionProvider>
    );
    act(() => screen.getByText('select').click());
    expect(screen.getByTestId('mode').textContent).toBe('active');
    expect(screen.getByTestId('count').textContent).toBe('1');
  });

  it('clearSelection でリセットされる', () => {
    render(
      <ContentSelectionProvider>
        <SelectionDisplay />
      </ContentSelectionProvider>
    );
    act(() => screen.getByText('select').click());
    act(() => screen.getByText('clear').click());
    expect(screen.getByTestId('mode').textContent).toBe('inactive');
    expect(screen.getByTestId('count').textContent).toBe('0');
  });
});
