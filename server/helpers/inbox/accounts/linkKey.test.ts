import { describe, expect, it } from 'vitest';
import { linkKeyOf } from './linkKey';

describe('linkKeyOf（同じリンクかを比べる鍵）', () => {
  it.each([
    ['https://twitter.com/Mizutama_Art', 'x.com/mizutama_art'],
    ['https://x.com/mizutama_art?s=20', 'x.com/mizutama_art'],
    ['https://mobile.twitter.com/mizutama_art/', 'x.com/mizutama_art'],
    ['https://www.x.com/mizutama_art/media', 'x.com/mizutama_art'],
    ['https://www.example.com/Mizu/', 'example.com/Mizu'],
    ['http://example.com/Mizu#top', 'example.com/Mizu'],
    ['https://example.com/user?id=1&utm_source=a', 'example.com/user?id=1'],
    ['https://mizutama.example.com/', 'mizutama.example.com']
  ])('%s → %s', (url, key) => {
    expect(linkKeyOf(url)).toBe(key);
  });

  it.each([
    'https://x.com/',
    'https://x.com/i/user/123',
    'https://twitter.com/intent/tweet?text=a',
    'https://twitter.com/search?q=a',
    'not a url'
  ])('人を指さない URL は null: %s', (url) => {
    expect(linkKeyOf(url)).toBeNull();
  });
});
