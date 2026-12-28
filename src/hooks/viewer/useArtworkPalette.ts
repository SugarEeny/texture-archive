/**
 * 責務: ジャケット画像 URL から、背景のグラデーションに使う色（色相 + 鮮やかさ、最大 3 つ）を取る。
 *       32×32 の canvas に縮めて画素を読み、pickArtworkPalette で選ぶ。
 * 利用元: useAudioNowPlaying（→ AudioArtworkBackdrop / 音声ビューアー全体の背景）
 * 依存: src/utils/artworkPalette.ts（pickArtworkPalette）/ Image・canvas（ブラウザ API）
 * 注意:
 *   - 戻り値は null（url なし・読み込み中・失敗）/ []（白黒など色が取れない）/ 色の配列。
 *     [] は「灰色の濃淡で敷く」、null は「敷かない」で、呼び出し側の扱いが違う。
 *   - url ごとのモジュールレベル LRU（50 件）+ in-flight Promise の dedup。成功だけキャッシュし、
 *     失敗（decode 失敗・canvas 汚染で getImageData が例外）は null を返して残さない。
 *   - キャッシュに当たれば描画中に同期で返す（Image を作らない・ちらつかない）。
 *   - url が変わったら古い結果を返さない。非同期の結果は then で state に入れ cleanup で取り消す。
 *   - テストは resetArtworkPaletteCacheForTest() を beforeEach で呼ぶ。
 */
import { useEffect, useState } from 'react';
import { pickArtworkPalette, type ArtworkHue } from '../../utils/artworkPalette';

const CACHE_MAX = 50;
const SIZE = 32;

const cache = new Map<string, ArtworkHue[] | null>();
const inflight = new Map<string, Promise<ArtworkHue[] | null>>();

export function resetArtworkPaletteCacheForTest(): void {
  cache.clear();
  inflight.clear();
}

function cacheGet(url: string): ArtworkHue[] | null | undefined {
  if (!cache.has(url)) return undefined;
  const v = cache.get(url) ?? null;
  cache.delete(url);
  cache.set(url, v);
  return v;
}

function cacheSet(url: string, value: ArtworkHue[] | null): void {
  cache.delete(url);
  cache.set(url, value);
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

async function computePalette(url: string): Promise<ArtworkHue[] | null> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, SIZE, SIZE);
  return pickArtworkPalette(ctx.getImageData(0, 0, SIZE, SIZE).data);
}

function loadPalette(url: string): Promise<ArtworkHue[] | null> {
  const pending = inflight.get(url);
  if (pending) return pending;
  const p = computePalette(url)
    .then((palette) => {
      cacheSet(url, palette);
      return palette;
    })
    .catch(() => null)
    .finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}

export function useArtworkPalette(url: string | null): ArtworkHue[] | null {
  const [result, setResult] = useState<{ url: string; palette: ArtworkHue[] | null } | null>(null);

  useEffect(() => {
    if (!url || cacheGet(url) !== undefined) return;
    let cancelled = false;
    void loadPalette(url).then((palette) => {
      if (!cancelled) setResult({ url, palette });
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (!url) return null;
  const cached = cacheGet(url);
  if (cached !== undefined) return cached;
  return result?.url === url ? result.palette : null;
}
