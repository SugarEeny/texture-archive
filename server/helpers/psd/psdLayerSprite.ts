/**
 * レイヤーパネルのサムネイル一覧を、48pxセルのスプライト画像（1枚の WebP）にまとめる
 * （手順7b）。各ノードは id（`psdLayerModel.ts`、上からの先行順）をセル番号として使い、
 * `columns` 列のグリッドへ `(id % columns, Math.floor(id / columns))` で配置する
 * （DTO 手順3・9 の `thumbs:{columns}` と対応）
 */
import sharp from 'sharp';

export const THUMB_CELL_SIZE = 48;

export interface ThumbSpriteSource {
  id: number;
  /** straight RGBA（stride=4） */
  straight: Buffer | Uint8ClampedArray;
  width: number;
  height: number;
}

export interface ThumbSprite {
  webp: Buffer;
  columns: number;
}

/** ノード数からグリッドの列数を求める（正方形に近い形にする） */
export function computeThumbColumns(nodeCount: number): number {
  return Math.max(1, Math.ceil(Math.sqrt(nodeCount)));
}

/**
 * `sources` を 48px セルへ contain（アスペクト比を保って収める。余白は透明）で収め、
 * `nodeCount` 個ぶんのグリッドへ配置した1枚の WebP を作る。`sources` に無い id の
 * セルは透明のまま（renderable:false のノード等）
 */
export async function buildThumbSprite(
  nodeCount: number,
  sources: readonly ThumbSpriteSource[]
): Promise<ThumbSprite> {
  const columns = computeThumbColumns(nodeCount);
  const rows = Math.max(1, Math.ceil(nodeCount / columns));
  const spriteWidth = columns * THUMB_CELL_SIZE;
  const spriteHeight = rows * THUMB_CELL_SIZE;

  const composites = await Promise.all(
    sources.map(async (source) => {
      const cell = await sharp(toBuffer(source.straight), {
        raw: { width: source.width, height: source.height, channels: 4 }
      })
        .resize(THUMB_CELL_SIZE, THUMB_CELL_SIZE, {
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 }
        })
        .png()
        .toBuffer();
      return {
        input: cell,
        left: (source.id % columns) * THUMB_CELL_SIZE,
        top: Math.floor(source.id / columns) * THUMB_CELL_SIZE
      };
    })
  );

  const webp = await sharp({
    create: {
      width: spriteWidth,
      height: spriteHeight,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    }
  })
    .composite(composites)
    .webp()
    .toBuffer();

  return { webp, columns };
}

function toBuffer(data: Buffer | Uint8ClampedArray): Buffer {
  return Buffer.isBuffer(data) ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
}
