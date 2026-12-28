import { describe, expect, it } from 'vitest';
import { relationUrlKey } from './relationUrl';

describe('relationUrlKey', () => {
  it.each([
    'http://example.com/posts/1',
    'https://www.example.com/posts/1/',
    'https://EXAMPLE.com/posts/1#comments',
    'https://example.com/posts/1?utm_source=x&UTM_medium=y',
    'example.com/posts/1'
  ])('%s は同じページとみなす', (url) => {
    expect(relationUrlKey(url)).toBe('example.com/posts/1');
  });

  it('意味のあるクエリは残し、並びの違いだけを無視する', () => {
    expect(relationUrlKey('https://example.com/v?b=2&a=1')).toBe(
      relationUrlKey('https://example.com/v?a=1&b=2')
    );
    expect(relationUrlKey('https://example.com/v?id=1')).not.toBe(
      relationUrlKey('https://example.com/v?id=2')
    );
  });

  it('パスの大文字小文字とポートは区別する', () => {
    expect(relationUrlKey('https://example.com/A')).not.toBe(
      relationUrlKey('https://example.com/a')
    );
    expect(relationUrlKey('https://example.com:8080/a')).not.toBe(
      relationUrlKey('https://example.com/a')
    );
  });

  it.each(['', '   ', 'javascript:alert(1)', 'data:text/html,x', 'https://'])(
    '%s は URL として受けない',
    (url) => {
      expect(relationUrlKey(url)).toBeNull();
    }
  );
});
