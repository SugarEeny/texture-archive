/**
 * アプリのアイコンの SVG（`public/icons/*.svg`）から、PNG と favicon.ico を書き出すスクリプト。
 *
 * 絵の正は SVG。PNG / ico は生成物なので手で編集せず、SVG を直したらこれを実行し直す。
 *
 * 実行:
 *   npm run icons:export
 */
import path from 'path';
import { readFile, writeFile } from 'fs/promises';
import sharp from 'sharp';
import { logger } from '../server/helpers/logger';

const PUBLIC_DIR = path.resolve(__dirname, '../public');

const PNG_TARGETS = [
  { source: 'icons/icon.svg', output: 'icons/icon-192.png', size: 192 },
  { source: 'icons/icon.svg', output: 'icons/icon-512.png', size: 512 },
  { source: 'icons/icon-maskable.svg', output: 'icons/icon-maskable-512.png', size: 512 },
  { source: 'icons/icon-apple.svg', output: 'apple-touch-icon.png', size: 180 }
];

const FAVICON_SOURCE = 'icons/icon-small.svg';
const FAVICON_SIZES = [16, 32, 48];

async function renderPng(source: string, size: number): Promise<Buffer> {
  const svg = await readFile(path.join(PUBLIC_DIR, source));
  return sharp(svg).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
}

/** PNG をそのまま格納する形式の ico を組み立てる（ヘッダー 6 バイト + 1 枚につき 16 バイトの目次） */
function buildIco(images: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  let offset = 6 + images.length * 16;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size, 0);
    entry.writeUInt8(size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });

  return Buffer.concat([header, ...entries, ...images.map(({ png }) => png)]);
}

async function main(): Promise<void> {
  for (const { source, output, size } of PNG_TARGETS) {
    await writeFile(path.join(PUBLIC_DIR, output), await renderPng(source, size));
  }
  const faviconImages = await Promise.all(
    FAVICON_SIZES.map(async (size) => ({ size, png: await renderPng(FAVICON_SOURCE, size) }))
  );
  await writeFile(path.join(PUBLIC_DIR, 'favicon.ico'), buildIco(faviconImages));
  logger.info('export-app-icons', 'アイコンを書き出しました');
}

main().catch((err: unknown) => {
  logger.error('export-app-icons', 'アイコンの書き出しに失敗しました', { err });
  process.exitCode = 1;
});
