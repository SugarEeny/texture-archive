/**
 * seed の image 形式（png / psd / clip）の 1 ファイルを作る。
 *
 * image 形式は「1 ファイル = 1 ページ」。絵は seed と添字から決定的に作る
 * （dHash は低周波の明暗しか見ないので、文字だけでなく背景・図形も変える）。
 */
import sharp from 'sharp';
import { writePsdBuffer } from 'ag-psd';
import type { Layer, Psd } from 'ag-psd';
import { createRandom, randomInt } from './seedRandom';
import {
  buildCanvasPreviewSqlite,
  buildClipChunk,
  buildClipFile as assembleClipFile
} from '../../server/test/fixtures/clipFixtures';

export const IMAGE_WIDTH = 1200;
export const IMAGE_HEIGHT = 900;
const FONT = "'Hiragino Sans', sans-serif";
const MAX_TITLE_CHARS = 24;
const TEXT_HEIGHT = 260;
const TEXT_TOP = IMAGE_HEIGHT - TEXT_HEIGHT;

interface Circle {
  cx: number;
  cy: number;
  r: number;
  color: string;
}

interface Scene {
  bgFrom: string;
  bgTo: string;
  circles: Circle[];
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hsl(random: () => number, lightMin: number, lightMax: number): string {
  const hue = randomInt(random, 0, 359);
  const sat = randomInt(random, 40, 80);
  return `hsl(${hue}, ${sat}%, ${randomInt(random, lightMin, lightMax)}%)`;
}

function buildScene(seedKey: string): Scene {
  const random = createRandom(seedKey);
  // 明暗を大きく振る（dHash が拾うのは低周波の明暗）
  const dark = random() < 0.5;
  const bgFrom = dark ? hsl(random, 10, 28) : hsl(random, 72, 90);
  const bgTo = dark ? hsl(random, 28, 45) : hsl(random, 50, 70);
  // 小さめの図形を多く、明暗を両極に振って散らす。大きな図形が数個だけだと、
  // 同じ作品の画像どうしの dHash256 距離が 80（差分グループの候補）を割る（実測 49）
  const circles: Circle[] = [];
  const count = randomInt(random, 28, 37);
  for (let i = 0; i < count; i++) {
    circles.push({
      cx: randomInt(random, 0, IMAGE_WIDTH),
      cy: randomInt(random, 0, IMAGE_HEIGHT),
      r: randomInt(random, 40, 160),
      color: random() < 0.5 ? hsl(random, 8, 30) : hsl(random, 70, 95)
    });
  }
  return { bgFrom, bgTo, circles };
}

function backgroundSvg(scene: Scene): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${IMAGE_WIDTH}" height="${IMAGE_HEIGHT}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${scene.bgFrom}"/><stop offset="1" stop-color="${scene.bgTo}"/></linearGradient></defs>
<rect width="100%" height="100%" fill="url(#g)"/></svg>`;
}

function shapesSvg(scene: Scene): string {
  const circles = scene.circles
    .map(
      (c) => `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" fill="${c.color}" fill-opacity="0.9"/>`
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${IMAGE_WIDTH}" height="${IMAGE_HEIGHT}">${circles}</svg>`;
}

function shortenTitle(title: string): string {
  const chars = Array.from(title);
  return chars.length > MAX_TITLE_CHARS
    ? `${chars.slice(0, MAX_TITLE_CHARS - 1).join('')}…`
    : title;
}

/** 題名と進み具合の帯（背景透明）。PSD の文字レイヤーにも使う */
function textSvg(title: string, caption: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${IMAGE_WIDTH}" height="${TEXT_HEIGHT}">
<rect x="40" y="20" width="${IMAGE_WIDTH - 80}" height="220" rx="24" fill="#000" fill-opacity="0.35"/>
<text x="80" y="120" font-family="${FONT}" font-size="56" font-weight="700" fill="#fff">${escapeXml(shortenTitle(title))}</text>
<text x="80" y="200" font-family="${FONT}" font-size="44" fill="#fff">${escapeXml(caption)}</text></svg>`;
}

async function renderScenePng(scene: Scene, title: string, caption: string): Promise<Buffer> {
  return sharp(Buffer.from(backgroundSvg(scene)))
    .composite([
      { input: Buffer.from(shapesSvg(scene)), top: 0, left: 0 },
      { input: Buffer.from(textSvg(title, caption)), top: TEXT_TOP, left: 0 }
    ])
    .png()
    .toBuffer();
}

/** png 1 ファイル（1200×900）。同じ入力なら同じ絵 */
export async function renderPngFile(input: {
  title: string;
  index: number;
  total: number;
  seed: string;
}): Promise<Buffer> {
  const scene = buildScene(`${input.seed}${input.index}`);
  return renderScenePng(scene, input.title, `${input.index} / ${input.total}`);
}

async function toRawRgba(svg: string): Promise<Uint8ClampedArray> {
  const data = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
  return new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
}

function psdLayer(name: string, top: number, height: number, data: Uint8ClampedArray): Layer {
  return {
    name,
    left: 0,
    top,
    right: IMAGE_WIDTH,
    bottom: top + height,
    imageData: { width: IMAGE_WIDTH, height, data }
  };
}

/**
 * psd 1 ファイル（背景・図形・文字の 3 レイヤー + 合成画像）。
 * 図形は半透明なので、レイヤーを切ると背景が透けて見え方が変わる
 */
export async function buildPsdFile(input: {
  title: string;
  index: number;
  seed: string;
}): Promise<Buffer> {
  const scene = buildScene(`${input.seed}${input.index}`);
  const caption = String(input.index);
  const [bg, shapes, text, mergedPng] = await Promise.all([
    toRawRgba(backgroundSvg(scene)),
    toRawRgba(shapesSvg(scene)),
    toRawRgba(textSvg(input.title, caption)),
    renderScenePng(scene, input.title, caption)
  ]);
  const merged = await sharp(mergedPng).ensureAlpha().raw().toBuffer();
  const psd: Psd = {
    width: IMAGE_WIDTH,
    height: IMAGE_HEIGHT,
    imageData: {
      width: IMAGE_WIDTH,
      height: IMAGE_HEIGHT,
      data: new Uint8ClampedArray(merged.buffer, merged.byteOffset, merged.length)
    },
    // 下から上の順
    children: [
      psdLayer('背景', 0, IMAGE_HEIGHT, bg),
      psdLayer('図形', 0, IMAGE_HEIGHT, shapes),
      psdLayer('文字', TEXT_TOP, TEXT_HEIGHT, text)
    ]
  };
  return writePsdBuffer(psd, { generateThumbnail: false });
}

/**
 * clip 1 ファイル（CanvasPreview に png を埋め込んだ最小構造）。
 * プレビューは作品の中の位置（index）で描く。1 枚目の png と同じ絵にすると差分グループに組まれる
 */
export async function buildClipFile(input: {
  title: string;
  index: number;
  total: number;
  seed: string;
}): Promise<Buffer> {
  const png = await renderPngFile(input);
  const sqlite = buildCanvasPreviewSqlite([
    { pwId: 1, imageData: png, imageWidth: IMAGE_WIDTH, imageHeight: IMAGE_HEIGHT }
  ]);
  return assembleClipFile({ chunks: [buildClipChunk('SQLi', sqlite)] });
}

/** bmp 1 ファイル（24bit 無圧縮・1200×900）。png と同じ絵を BMP の行並び（下から上・BGR・4 バイト境界）で書く */
export async function buildBmpFile(input: {
  title: string;
  index: number;
  total: number;
  seed: string;
}): Promise<Buffer> {
  const png = await renderPngFile(input);
  const rgb = await sharp(png).removeAlpha().raw().toBuffer();
  const rowBytes = Math.ceil((IMAGE_WIDTH * 3) / 4) * 4;
  const pixels = Buffer.alloc(rowBytes * IMAGE_HEIGHT);
  for (let y = 0; y < IMAGE_HEIGHT; y++) {
    const dstRow = (IMAGE_HEIGHT - 1 - y) * rowBytes;
    for (let x = 0; x < IMAGE_WIDTH; x++) {
      const src = (y * IMAGE_WIDTH + x) * 3;
      const dst = dstRow + x * 3;
      pixels[dst] = rgb[src + 2];
      pixels[dst + 1] = rgb[src + 1];
      pixels[dst + 2] = rgb[src];
    }
  }
  const header = Buffer.alloc(54);
  header.write('BM', 0, 'ascii');
  header.writeUInt32LE(54 + pixels.length, 2);
  header.writeUInt32LE(54, 10); // 画素データの位置
  header.writeUInt32LE(40, 14); // BITMAPINFOHEADER
  header.writeInt32LE(IMAGE_WIDTH, 18);
  header.writeInt32LE(IMAGE_HEIGHT, 22);
  header.writeUInt16LE(1, 26); // planes
  header.writeUInt16LE(24, 28); // bpp
  header.writeUInt32LE(pixels.length, 34);
  return Buffer.concat([header, pixels]);
}
