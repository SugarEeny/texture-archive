import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIENT_ID_PATTERN } from '../types/serverEvents';
import { getClientId, resetClientIdForTest } from './clientId';

beforeEach(() => resetClientIdForTest());
afterEach(() => vi.unstubAllGlobals());

describe('getClientId', () => {
  it('CLIENT_ID_PATTERN に合う形式', () => {
    expect(getClientId()).toMatch(CLIENT_ID_PATTERN);
  });

  it('2 回呼んでも同じ値', () => {
    expect(getClientId()).toBe(getClientId());
  });

  it('crypto.randomUUID が無くても形式が合う', () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    expect(getClientId()).toMatch(CLIENT_ID_PATTERN);
  });
});
