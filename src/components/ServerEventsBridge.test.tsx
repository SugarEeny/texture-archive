import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

let mockIsAdmin = true;
let mockLoggedIn = true;
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockLoggedIn ? { id: 1 } : null, isAdmin: mockIsAdmin })
}));
vi.mock('../services/api', () => ({
  api: { getInboxCounts: vi.fn().mockResolvedValue({ metadata: 0, creators: 0, publishers: 0 }) }
}));

import {
  resetServerEventsForTest,
  setEventSourceFactoryForTest,
  type ServerEventSourceLike
} from '../utils/serverEventsStore';
import { ServerEventsBridge } from './ServerEventsBridge';

let sources: Array<ServerEventSourceLike & { close: ReturnType<typeof vi.fn> }>;

beforeEach(() => {
  mockLoggedIn = true;
  sources = [];
  setEventSourceFactoryForTest(() => {
    const s = { readyState: 0, addEventListener: vi.fn(), close: vi.fn() };
    sources.push(s);
    return s;
  });
});

afterEach(() => {
  resetServerEventsForTest();
});

describe('ServerEventsBridge', () => {
  it('admin なら繋ぐ', () => {
    mockIsAdmin = true;
    render(<ServerEventsBridge />);
    expect(sources).toHaveLength(1);
  });

  it('admin でない一般ユーザーでも繋ぐ', () => {
    mockIsAdmin = false;
    render(<ServerEventsBridge />);
    expect(sources).toHaveLength(1);
  });

  it('ログインしていなければ繋がない', () => {
    mockIsAdmin = false;
    mockLoggedIn = false;
    render(<ServerEventsBridge />);
    expect(sources).toHaveLength(0);
  });

  it('アンマウントで閉じる', () => {
    mockIsAdmin = true;
    const { unmount } = render(<ServerEventsBridge />);
    unmount();
    expect(sources[0].close).toHaveBeenCalled();
  });

  it('何も描かない', () => {
    mockIsAdmin = false;
    const { container } = render(<ServerEventsBridge />);
    expect(container).toBeEmptyDOMElement();
  });
});
