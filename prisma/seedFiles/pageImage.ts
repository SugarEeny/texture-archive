/**
 * seed のページ画像（1000×1414 の JPEG）を sharp の SVG 描画で作る。
 *
 * dHash は低周波の明暗しか見ないので、文字だけ変えると全ページが同じ絵と判定される。
 * そこで背景色・大きな図形の位置と大きさ・明暗を `seed + page` の乱数で変える。
 * variantMark（差分の印）は小さな帯を重ねるだけにして、親ページとの dHash 距離を小さく保つ。
 */
import sharp from 'sharp';
import { createRandom } from './seedRandom';

export const PAGE_WIDTH = 1000;
export const PAGE_HEIGHT = 1414;

export interface PageImageInput {
  title: string;
  page: number;
  total: number;
  formatLabel: string;
  seed: string;
  /** 差分の印（例: 「差分」）。指定すると下端に小さな帯を重ねる */
  variantMark?: string;
}

const FONT = 'Hiragino Sans, Hiragino Kaku Gothic ProN, sans-serif';
const MAX_TITLE_CHARS = 20;

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 長い題名は字数で切って省略記号を付ける（コードポイント単位） */
function shortenTitle(title: string): string {
  const chars = Array.from(title);
  return chars.length <= MAX_TITLE_CHARS
    ? title
    : `${chars.slice(0, MAX_TITLE_CHARS - 1).join('')}…`;
}

function hsl(h: number, s: number, l: number): string {
  return `hsl(${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%)`;
}

/** 背景と大きな図形（乱数で決まる部分。文字や印は含めない） */
function buildBackground(seed: string, page: number): string {
  const rnd = createRandom(`${seed}#${page}`);
  const baseH = rnd() * 360;
  const baseL = 20 + rnd() * 60;
  let svg = `<rect width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}" fill="${hsl(baseH, 40 + rnd() * 30, baseL)}"/>`;
  const shapeCount = 28 + Math.floor(rnd() * 10);
  for (let i = 0; i < shapeCount; i++) {
    const fill = hsl(
      (baseH + 40 + rnd() * 200) % 360,
      30 + rnd() * 50,
      rnd() < 0.5 ? 8 + rnd() * 25 : 70 + rnd() * 25
    );
    const x = rnd() * PAGE_WIDTH;
    const y = rnd() * PAGE_HEIGHT;
    if (rnd() < 0.5) {
      svg += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(40 + rnd() * 140).toFixed(0)}" fill="${fill}"/>`;
    } else {
      const w = 60 + rnd() * 280;
      const h = 60 + rnd() * 340;
      svg += `<rect x="${(x - w / 2).toFixed(0)}" y="${(y - h / 2).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="${fill}"/>`;
    }
  }
  return svg;
}

function buildForeground(input: PageImageInput): string {
  const lines = [
    { text: shortenTitle(input.title), size: 56, y: 640 },
    { text: `p.${input.page}`, size: 120, y: 790 },
    { text: `全 ${input.total} ページ`, size: 44, y: 870 },
    { text: input.formatLabel, size: 40, y: 940 },
    { text: `${PAGE_WIDTH}×${PAGE_HEIGHT}`, size: 36, y: 1000 }
  ];
  let svg = `<rect x="80" y="520" width="840" height="540" rx="24" fill="rgba(255,255,255,0.5)"/>`;
  for (const l of lines) {
    svg += `<text x="500" y="${l.y}" font-family="${FONT}" font-size="${l.size}" font-weight="bold" fill="#222" text-anchor="middle">${escapeXml(l.text)}</text>`;
  }
  if (input.variantMark) {
    svg += `<rect x="330" y="1260" width="340" height="90" rx="12" fill="rgba(200,30,30,0.85)"/>`;
    svg += `<text x="500" y="1325" font-family="${FONT}" font-size="56" font-weight="bold" fill="#fff" text-anchor="middle">${escapeXml(input.variantMark)}</text>`;
  }
  return svg;
}

export async function renderPageImage(input: PageImageInput): Promise<Buffer> {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}">` +
    buildBackground(input.seed, input.page) +
    buildForeground(input) +
    `</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
}
