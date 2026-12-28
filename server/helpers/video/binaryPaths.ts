import { createRequire } from 'module';

type Load = (name: string) => unknown;

/**
 * npm のパッケージに入っている実行ファイル（手元の開発用）。使うときにだけ読み込む。
 * 配布する Docker のイメージでは Alpine の ffmpeg を使い、このパッケージ自体を外しているので
 * （GPL の実行ファイルを使わないまま配らないため）、先頭で import すると起動できない。
 */
const loadPackage: Load = createRequire(__filename);

function fromPackage(read: () => string | null | undefined): string | undefined {
  try {
    return read() ?? undefined;
  } catch {
    // 入っていない・この環境に対応していない → PATH 上のものに任せる
    return undefined;
  }
}

/** FFMPEG_PATH → npm の ffmpeg-static → undefined（PATH 上の ffmpeg） */
export function resolveFfmpegPath(
  env: NodeJS.ProcessEnv = process.env,
  load: Load = loadPackage
): string | undefined {
  return env.FFMPEG_PATH ?? fromPackage(() => load('ffmpeg-static') as string | null);
}

/**
 * FFPROBE_PATH → npm の @ffprobe-installer/ffprobe → undefined（PATH 上の ffprobe）。
 * ffprobe-static は darwin-arm64 の実体が x86_64 で、Rosetta の無い macOS では起動できなかった
 */
export function resolveFfprobePath(
  env: NodeJS.ProcessEnv = process.env,
  load: Load = loadPackage
): string | undefined {
  return (
    env.FFPROBE_PATH ??
    fromPackage(() => (load('@ffprobe-installer/ffprobe') as { path: string }).path)
  );
}
