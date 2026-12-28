export type PageQuality = 'light' | 'thumb' | 'original';

export const PAGE_QUALITY_LONG_EDGE: Record<PageQuality, number | null> = {
  thumb: 256,
  light: 2048,
  original: null
};

export function parsePageQuality(raw: unknown): PageQuality {
  if (raw === 'light') return 'light';
  if (raw === 'thumb') return 'thumb';
  return 'original';
}
