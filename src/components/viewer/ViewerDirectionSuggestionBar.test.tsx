import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerDirectionSuggestionBar } from './ViewerDirectionSuggestionBar';
import type { useDirectionOnOpen } from '../../hooks/viewer/useDirectionOnOpen';

function makeDirectionOnOpen(
  overrides: Partial<ReturnType<typeof useDirectionOnOpen>> = {}
): ReturnType<typeof useDirectionOnOpen> {
  return {
    suggestion: { contentId: 1, direction: 'rtl' },
    acceptOnce: vi.fn(),
    acceptForSession: vi.fn(),
    acceptAlways: vi.fn(),
    dismiss: vi.fn(),
    ...overrides
  };
}

describe('ViewerDirectionSuggestionBar', () => {
  it('suggestion が null なら何も描かない', () => {
    const { container } = render(
      <ViewerDirectionSuggestionBar directionOnOpen={makeDirectionOnOpen({ suggestion: null })} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('direction=rtl のとき「この作品は右綴じです」を表示する', () => {
    render(
      <ViewerDirectionSuggestionBar
        directionOnOpen={makeDirectionOnOpen({
          suggestion: { contentId: 1, direction: 'rtl' }
        })}
      />
    );
    expect(screen.getByText('この作品は右綴じです')).toBeInTheDocument();
  });

  it('direction=ltr のとき「この作品は左綴じです」を表示する', () => {
    render(
      <ViewerDirectionSuggestionBar
        directionOnOpen={makeDirectionOnOpen({
          suggestion: { contentId: 1, direction: 'ltr' }
        })}
      />
    );
    expect(screen.getByText('この作品は左綴じです')).toBeInTheDocument();
  });

  it('「今回だけ」で acceptOnce が呼ばれる', async () => {
    const acceptOnce = vi.fn();
    const user = userEvent.setup();
    render(<ViewerDirectionSuggestionBar directionOnOpen={makeDirectionOnOpen({ acceptOnce })} />);
    await user.click(screen.getByText('今回だけ'));
    expect(acceptOnce).toHaveBeenCalledTimes(1);
  });

  it('「ビューアを閉じるまで」で acceptForSession が呼ばれる', async () => {
    const acceptForSession = vi.fn();
    const user = userEvent.setup();
    render(
      <ViewerDirectionSuggestionBar directionOnOpen={makeDirectionOnOpen({ acceptForSession })} />
    );
    await user.click(screen.getByText('ビューアを閉じるまで'));
    expect(acceptForSession).toHaveBeenCalledTimes(1);
  });

  it('「常に作品を優先」で acceptAlways が呼ばれる', async () => {
    const acceptAlways = vi.fn();
    const user = userEvent.setup();
    render(
      <ViewerDirectionSuggestionBar directionOnOpen={makeDirectionOnOpen({ acceptAlways })} />
    );
    await user.click(screen.getByText('常に作品を優先'));
    expect(acceptAlways).toHaveBeenCalledTimes(1);
  });

  it('× ボタン（閉じる）で dismiss が呼ばれる', async () => {
    const dismiss = vi.fn();
    const user = userEvent.setup();
    render(<ViewerDirectionSuggestionBar directionOnOpen={makeDirectionOnOpen({ dismiss })} />);
    await user.click(screen.getByLabelText('閉じる'));
    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});
