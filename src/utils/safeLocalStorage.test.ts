import { describe, it, expect, afterEach, vi } from 'vitest';
import { safeGetItem, safeSetItem, safeRemoveItem } from './safeLocalStorage';

describe('safeLocalStorage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('set → get のラウンドトリップができる', () => {
    safeSetItem('ta:test:key', 'value1');
    expect(safeGetItem('ta:test:key')).toBe('value1');
  });

  it('存在しないキーの get は null を返す', () => {
    expect(safeGetItem('ta:test:missing')).toBeNull();
  });

  it('getItem が例外を投げても throw せず null を返す', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(() => safeGetItem('ta:test:key')).not.toThrow();
    expect(safeGetItem('ta:test:key')).toBeNull();
  });

  it('setItem が例外を投げても throw しない（no-op）', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => safeSetItem('ta:test:key', 'value')).not.toThrow();
  });

  it('set したキーを remove すると get が null になる', () => {
    safeSetItem('ta:test:key', 'value1');
    safeRemoveItem('ta:test:key');
    expect(safeGetItem('ta:test:key')).toBeNull();
  });

  it('存在しないキーの remove は何もしない（throw しない）', () => {
    expect(() => safeRemoveItem('ta:test:missing')).not.toThrow();
  });

  it('removeItem が例外を投げても throw しない（no-op）', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(() => safeRemoveItem('ta:test:key')).not.toThrow();
  });
});
