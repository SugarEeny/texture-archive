import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { seedInboxCountsForTest, resetInboxCountsForTest } from '../../utils/inboxCountsStore';
import { MemoryRouter } from 'react-router-dom';
import { HeaderLocationSlot } from './HeaderLocationSlot';
import {
  MockAudioProviders,
  createMockAudioQueueValue,
  createMockAudioQueueItem
} from '../../test-utils/mockAudioQueue';
import {
  MockPersistentVideoProvider,
  createMockPersistentVideoValue,
  createMockVideoSession,
  createMockPip
} from '../../test-utils/mockPersistentVideo';
import type { AudioQueueContextValue } from '../../contexts/PersistentAudioContext';
import type { PersistentVideoContextValue } from '../../contexts/PersistentVideoContext';
import { useAuth } from '../../contexts/AuthContext';
import type { AuthContextValue } from '../../contexts/AuthContext';

vi.mock('../../contexts/AuthContext');

function renderSlot(
  path: string,
  queue?: AudioQueueContextValue,
  video?: PersistentVideoContextValue,
  isAdmin = true
) {
  vi.mocked(useAuth).mockReturnValue({ isAdmin } as AuthContextValue);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MockPersistentVideoProvider value={video}>
        <MockAudioProviders queue={queue}>
          <HeaderLocationSlot />
        </MockAudioProviders>
      </MockPersistentVideoProvider>
    </MemoryRouter>
  );
}

function swipeLeft(target: Element) {
  const ev = (type: string, x: number) =>
    fireEvent(
      target,
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: 'touch',
        clientX: x,
        clientY: 300
      })
    );
  ev('pointerdown', 300);
  ev('pointermove', 200);
  ev('pointerup', 100);
}

const activeQueue = () =>
  createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)], currentIndex: 0 });
const activePipVideo = () =>
  createMockPersistentVideoValue({
    session: createMockVideoSession(),
    pip: createMockPip({ active: true })
  });

describe('HeaderLocationSlot', () => {
  beforeEach(() => {
    resetInboxCountsForTest();
  });

  it('admin が /inbox/creators を見ていると、点とメニューのバッジが出る', async () => {
    seedInboxCountsForTest({ metadata: 12, creators: 3, publishers: 0 });
    renderSlot('/inbox/creators');
    expect(screen.getByTestId('attention-dot')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /クリエイター/ }));
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('非 admin は件数を使わない（seed しても点もバッジも出ない）', () => {
    seedInboxCountsForTest({ metadata: 12, creators: 3, publishers: 0 });
    renderSlot('/inbox/creators', undefined, undefined, false);
    expect(screen.queryByTestId('attention-dot')).not.toBeInTheDocument();
  });

  it('ミニプレイヤー無しならパンくずだけで切替ボタンは出ない', () => {
    renderSlot('/creators');
    expect(screen.getByRole('button', { name: /クリエイター/ })).toBeInTheDocument();
    expect(screen.queryByTestId('mini-player')).toBeNull();
    expect(screen.queryByRole('button', { name: 'ミニプレイヤーを表示' })).toBeNull();
    expect(screen.queryByRole('button', { name: '現在地を表示' })).toBeNull();
  });

  it('音声再生中は既定でミニプレイヤー、「現在地を表示」でパンくず、「ミニプレイヤーを表示」で戻る', () => {
    renderSlot('/creators', activeQueue());
    expect(screen.getByTestId('mini-player')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /クリエイター/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '現在地を表示' }));
    expect(screen.getByRole('button', { name: /クリエイター/ })).toBeInTheDocument();
    expect(screen.queryByTestId('mini-player')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'ミニプレイヤーを表示' }));
    expect(screen.getByTestId('mini-player')).toBeInTheDocument();
  });

  it('切替ボタンはパンくず・ミニプレイヤーより DOM 上で後ろ（右端）にある', () => {
    renderSlot('/creators', activeQueue());
    expect(
      screen
        .getByTestId('mini-player')
        .compareDocumentPosition(screen.getByRole('button', { name: '現在地を表示' })) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '現在地を表示' }));
    expect(
      screen
        .getByRole('button', { name: /クリエイター/ })
        .compareDocumentPosition(screen.getByRole('button', { name: 'ミニプレイヤーを表示' })) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('動画 PiP のときは既定でパンくず', () => {
    renderSlot('/creators', undefined, activePipVideo());
    expect(screen.getByRole('button', { name: /クリエイター/ })).toBeInTheDocument();
    expect(screen.queryByTestId('mini-player')).toBeNull();
    expect(screen.getByRole('button', { name: 'ミニプレイヤーを表示' })).toBeInTheDocument();
  });

  it('解決できない URL でミニプレイヤー稼働中ならミニプレイヤーだけ（ボタン無し）', () => {
    renderSlot('/no-such-page-xyz', activeQueue());
    expect(screen.getByTestId('mini-player')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '現在地を表示' })).toBeNull();
  });

  it('解決できない URL でミニプレイヤーも無ければ何も出さない', () => {
    const { container } = renderSlot('/no-such-page-xyz');
    expect(container).toBeEmptyDOMElement();
  });

  it('ホイールとスワイプでもミニ ⇄ パンくずを切り替える（click は 1 回捨てる）', () => {
    renderSlot('/creators', activeQueue());
    const area = screen.getByTestId('mini-player').parentElement!.parentElement!;
    fireEvent.wheel(area, { deltaY: 40 });
    expect(screen.getByRole('button', { name: /クリエイター/ })).toBeInTheDocument();

    const crumb = screen.getByRole('button', { name: /クリエイター/ });
    const root = crumb.closest('.flex.w-full')!;
    swipeLeft(root);
    expect(screen.getByTestId('mini-player')).toBeInTheDocument();
    const onClick = vi.fn();
    root.addEventListener('click', onClick);
    fireEvent.click(screen.getByTestId('mini-player'));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('ミニプレイヤー無しならホイールを preventDefault しない', () => {
    const { container } = renderSlot('/creators');
    expect(fireEvent.wheel(container.firstElementChild!, { deltaY: 40 })).toBe(true);
  });

  it('ボタンで切り替えると右から入るアニメが付き、最初は付かない', () => {
    renderSlot('/creators', activeQueue());
    expect(document.querySelector('[data-header-slide]')!.className).not.toContain('animate-in');
    fireEvent.click(screen.getByRole('button', { name: '現在地を表示' }));
    expect(document.querySelector('[data-header-slide]')!.className).toContain(
      'slide-in-from-right-'
    );
  });

  it('ホイール上は左から入る', () => {
    renderSlot('/creators', activeQueue());
    const area = document.querySelector('[data-header-slide]')!.parentElement!;
    fireEvent.wheel(area, { deltaY: -40 });
    expect(document.querySelector('[data-header-slide]')!.className).toContain(
      'slide-in-from-left-'
    );
  });
});
