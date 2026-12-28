import { describe, it, expect } from 'vitest';
import { parseShellKey, selectedShellKey } from './shellTabKey';

describe('shellTabKey', () => {
  it('slot: / article: を分解する', () => {
    expect(parseShellKey('slot:variant_5')).toEqual({ kind: 'slot', id: 'variant_5' });
    expect(parseShellKey('article:abc')).toEqual({ kind: 'article', id: 'abc' });
  });

  it('selectedShellKey: 記事タブが開いていれば記事、閉じていればスロット', () => {
    expect(selectedShellKey(true, 'k1', 'main')).toBe('article:k1');
    expect(selectedShellKey(false, 'k1', 'v1')).toBe('slot:v1');
    expect(selectedShellKey(true, null, 'main')).toBe('article:');
  });
});
