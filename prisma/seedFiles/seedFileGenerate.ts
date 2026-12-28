/**
 * 仕様（SeedFileSpec）から、ディレクトリにファイル一式を作る。
 *
 * 各形式の生成器（pageImage / imageFiles / avGenerate / documentFiles / gameZip）を
 * 仕様の形に結びつけるだけの層。ファイル名は buildDbOnlyRows と一致させる
 * （SEED_FILES=0 の行と実ファイルで名前が食い違わないように）。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeCbz, type CbzEntry } from './cbzWriter';
import { generateAudio, generateVideo } from './avGenerate';
import { buildAozoraText, buildEpub } from './documentFiles';
import { buildGameZip } from './gameZip';
import { buildBmpFile, buildClipFile, buildPsdFile, renderPngFile } from './imageFiles';
import { renderPageImage } from './pageImage';
import { pageName, safeFileName, type SeedFileSpec } from './seedFileSpec';

const AUTHOR = 'seed 作者';

/** ffmpeg が要る仕様か（音声・動画） */
export function needsFfmpeg(spec: SeedFileSpec): boolean {
  return spec.kind === 'audio' || spec.kind === 'video';
}

async function generatePages(spec: Extract<SeedFileSpec, { kind: 'pages' }>, dir: string) {
  // 差分は親と同じ題名・総ページ数・seed で描き、先頭 pages 枚に印を重ねる
  const title = spec.variantOf?.parentTitle ?? spec.title;
  const total = spec.variantOf?.parentPages ?? spec.pages;
  const entries: CbzEntry[] = [];
  for (let i = 0; i < spec.pages; i++) {
    entries.push({
      name: pageName(i),
      data: await renderPageImage({
        title,
        page: i + 1,
        total,
        formatLabel: spec.format.toUpperCase(),
        seed: title,
        variantMark: spec.variantOf?.mark
      })
    });
  }
  await writeCbz(path.join(dir, 'content.cbz'), entries);
}

async function generateImages(spec: Extract<SeedFileSpec, { kind: 'images' }>, dir: string) {
  const total = spec.files.length;
  for (const [i, file] of spec.files.entries()) {
    const input = { title: spec.title, index: i + 1, total, seed: spec.title };
    const data =
      file.type === 'png'
        ? await renderPngFile(input)
        : file.type === 'psd'
          ? await buildPsdFile(input)
          : file.type === 'bmp'
            ? await buildBmpFile(input)
            : await buildClipFile(input);
    await fs.writeFile(path.join(dir, file.name), data);
  }
}

async function generateAv(
  spec: Extract<SeedFileSpec, { kind: 'audio' | 'video' }>,
  dir: string,
  ffmpeg: string
) {
  if (spec.kind === 'audio') {
    for (const t of spec.tracks) {
      await generateAudio(ffmpeg, {
        outPath: path.join(dir, t.name),
        durationMs: t.durationMs,
        seed: `${spec.title}#${t.track}`,
        channels: spec.format === 'voice' ? 1 : 2,
        bitrateKbps: spec.format === 'voice' ? 64 : 96,
        tags: { title: `${spec.title} ${t.track}`, album: spec.title, track: t.track }
      });
    }
    return;
  }
  for (const [i, f] of spec.files.entries()) {
    // 背景 PNG は作品ごとの絵。ファイル一式には残さず、作った直後に消す
    const background = path.join(dir, `.bg${i}.png`);
    await fs.writeFile(
      background,
      await renderPngFile({
        title: spec.title,
        index: i + 1,
        total: spec.files.length,
        seed: spec.title
      })
    );
    try {
      await generateVideo(ffmpeg, {
        outPath: path.join(dir, f.name),
        durationMs: f.durationMs,
        backgroundPng: background,
        seed: `${spec.title}#${i + 1}`,
        dualAudio: f.dualAudio,
        hevc: f.hevc === true,
        height: f.height
      });
    } finally {
      await fs.rm(background, { force: true });
    }
  }
}

/** spec のファイル一式を dir に作る。音声・動画は ffmpeg が必要（無ければ例外） */
export async function generateSpecFiles(
  spec: SeedFileSpec,
  dir: string,
  ffmpeg: string | null
): Promise<void> {
  switch (spec.kind) {
    case 'pages':
      return generatePages(spec, dir);
    case 'images':
      return generateImages(spec, dir);
    case 'audio':
    case 'video':
      if (!ffmpeg) throw new Error('ffmpeg が見つからない');
      return generateAv(spec, dir, ffmpeg);
    case 'document': {
      const input = { title: spec.title, author: AUTHOR, seed: spec.title };
      const name = `${safeFileName(spec.title)}.${spec.type}`;
      const data = spec.type === 'txt' ? buildAozoraText(input) : await buildEpub(input);
      return fs.writeFile(path.join(dir, name), data);
    }
    case 'rawZip': {
      for (const z of spec.zips) {
        const data = await buildGameZip({
          title: spec.title,
          sizeBytes: z.sizeBytes,
          seed: z.name
        });
        await fs.writeFile(path.join(dir, z.name), data);
      }
      return;
    }
  }
}
