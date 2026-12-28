import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { resetClientIdForTest } from '../../utils/clientId';
import {
  enableServerEvents,
  resetServerEventsForTest,
  setEventSourceFactoryForTest,
  type ServerEventSourceLike
} from '../../utils/serverEventsStore';
import { InboxStaleBanner } from './InboxStaleBanner';

class FakeEventSource implements ServerEventSourceLike {
  readyState = 0;
  close = vi.fn();
  private listeners = new Map<string, Array<(ev: Event) => void>>();
  addEventListener(type: string, l: (ev: Event) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), l]);
  }
  fire(type: string, ev: Event): void {
    for (const l of this.listeners.get(type) ?? []) l(ev);
  }
}

let source: FakeEventSource;
const fireOthers = () =>
  act(() => {
    source.fire('inbox', new MessageEvent('inbox', { data: '{"origins":[null]}' }));
  });

beforeEach(() => {
  resetServerEventsForTest();
  resetClientIdForTest();
  source = new FakeEventSource();
  setEventSourceFactoryForTest(() => source);
  enableServerEvents();
});

afterEach(() => {
  resetServerEventsForTest();
});

describe('InboxStaleBanner', () => {
  it('古くなっていなければ何も描かない', () => {
    const { container } = render(<InboxStaleBanner onRefresh={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('他人の合図で role=status の文言と「更新」が出る', () => {
    render(<InboxStaleBanner onRefresh={vi.fn()} />);
    fireOthers();
    expect(screen.getByRole('status')).toHaveTextContent('一覧が更新されています');
    expect(screen.getByRole('button', { name: '更新' })).toBeInTheDocument();
  });

  it('count があり増えていれば「新しく N 件届きました」', async () => {
    const count = { displayed: 3, probe: () => Promise.resolve(5) };
    render(<InboxStaleBanner onRefresh={vi.fn()} count={count} />);
    fireOthers();
    await act(async () => {});
    expect(screen.getByRole('status')).toHaveTextContent('新しく 2 件届きました');
  });

  it('「更新」を押すと onRefresh が呼ばれ帯が消える', async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    render(<InboxStaleBanner onRefresh={onRefresh} />);
    fireOthers();
    await userEvent.click(screen.getByRole('button', { name: '更新' }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('onRefresh が reject したら帯が戻る', async () => {
    const onRefresh = vi.fn().mockRejectedValue(new Error('x'));
    render(<InboxStaleBanner onRefresh={onRefresh} />);
    fireOthers();
    await userEvent.click(screen.getByRole('button', { name: '更新' }));
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
  });
});
