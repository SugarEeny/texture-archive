/**
 * 動画の変換の速さを測る CLI。GPU で変換できているか・低スペックの機械で間に合うかを確かめる。
 * 1080p の試験動画をその場で作り、本番と同じ引数で 720p へ変換して CPU 時間と実時間を出す。
 * 作品・DB・キャッシュには触らない（一時フォルダだけを使い、最後に消す）。
 * 開発: npx tsx server/scripts/videoBench.ts
 * 本番（Docker）: node dist/server/server/scripts/videoBench.js
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolvedFfmpegPath } from '../helpers/video/ffmpegConfig';
import { getCachedEncoderNames, probeVideoCapabilities } from '../helpers/video/videoCapabilities';
import {
  BENCH_HEIGHT,
  BENCH_SOURCES,
  type BenchRow,
  benchEncoders,
  buildBenchArgs,
  formatBenchTable,
  parseBenchmark,
  usedSoftwareDecode
} from '../helpers/video/videoBench';

const FFMPEG = resolvedFfmpegPath ?? 'ffmpeg';

/** 1 回の変換の待ち時間の上限。GPU の初期化が固まっても計測全体は止めない */
const RUN_TIMEOUT_MS = 180_000;

function runFfmpeg(args: string[]): Promise<{ ok: boolean; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(FFMPEG, ['-hide_banner', '-nostats', ...args], {
      stdio: ['ignore', 'ignore', 'pipe']
    });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const timer = setTimeout(() => child.kill('SIGKILL'), RUN_TIMEOUT_MS);
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, stderr: String(e) });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, stderr });
    });
  });
}

/** stderr の最後の数行（失敗の理由を見るため） */
const tail = (s: string) => s.trim().split('\n').slice(-3).join(' / ');

async function benchSource(
  dir: string,
  source: (typeof BENCH_SOURCES)[number],
  encoders: string[]
): Promise<BenchRow[]> {
  const input = path.join(dir, source.fileName);
  const made = await runFfmpeg(['-y', '-loglevel', 'error', ...source.args, input]);
  if (!made.ok) {
    process.stderr.write(`試験動画を作れませんでした（${source.name}）: ${tail(made.stderr)}\n`);
    return [];
  }
  const rows: BenchRow[] = [];
  for (const encoder of encoders) {
    const outDir = path.join(dir, `out-${encoder}`);
    await fs.mkdir(outDir, { recursive: true });
    const run = await runFfmpeg(
      buildBenchArgs({ inputPath: input, encoder, height: BENCH_HEIGHT, outDir })
    );
    const result = run.ok ? parseBenchmark(run.stderr) : null;
    if (!result) process.stderr.write(`失敗（${source.name} / ${encoder}）: ${tail(run.stderr)}\n`);
    rows.push({
      source: source.name,
      encoder,
      result,
      softwareDecode: usedSoftwareDecode(encoder, run.stderr)
    });
    await fs.rm(outDir, { recursive: true, force: true });
  }
  await fs.rm(input, { force: true });
  return rows;
}

async function main(): Promise<number> {
  await probeVideoCapabilities();
  const encoders = benchEncoders(getCachedEncoderNames());
  process.stdout.write(
    `測るエンコーダ: ${encoders.join(', ')}（${BENCH_HEIGHT}p へ縮小・VAAPI の装置: ${process.env.TA_VAAPI_DEVICE ?? '既定'}）\n`
  );
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-video-bench-'));
  try {
    const rows: BenchRow[] = [];
    for (const source of BENCH_SOURCES) {
      rows.push(...(await benchSource(dir, source, encoders)));
    }
    process.stdout.write(`\n${formatBenchTable(rows)}\n`);
    return rows.some((r) => !r.result) ? 1 : 0;
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
);
