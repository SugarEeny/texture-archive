import { spawn } from 'child_process';
import { resolvedFfmpegPath } from './video/ffmpegConfig';

const FFMPEG = resolvedFfmpegPath ?? 'ffmpeg';

/** バッファ先頭が BMP の署名（'BM'）か */
export const isBmp = (buffer: Buffer) =>
  buffer.length >= 2 && buffer[0] === 0x42 && buffer[1] === 0x4d;

/** ffmpeg で stdin の BMP を PNG にして stdout から返す。失敗は reject */
export function bmpToPng(buffer: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      FFMPEG,
      [
        '-v',
        'error',
        '-f',
        'bmp_pipe',
        '-i',
        'pipe:0',
        '-frames:v',
        '1',
        '-f',
        'image2pipe',
        '-c:v',
        'png',
        'pipe:1'
      ],
      { stdio: ['pipe', 'pipe', 'ignore'] }
    );
    const chunks: Buffer[] = [];
    proc.stdout.on('data', (c: Buffer) => chunks.push(c));
    proc.on('error', reject);
    proc.on('close', (code) => {
      const out = Buffer.concat(chunks);
      if (code === 0 && out.length > 0) resolve(out);
      else reject(new Error(`ffmpeg の BMP 変換に失敗しました (exit ${code})`));
    });
    // 入力を読み切る前に ffmpeg が終わると EPIPE が出る。結果は close で判定するので握りつぶす
    proc.stdin.on('error', () => {});
    proc.stdin.end(buffer);
  });
}

/**
 * sharp に渡せる形にする。sharp は BMP を読めないので、先頭が 'BM' なら ffmpeg で PNG にする。
 * 変換に失敗したら元のバッファを返す（呼び出し側の sharp が元のエラーで失敗する）。
 */
export async function toSharpInput(buffer: Buffer): Promise<Buffer> {
  return isBmp(buffer) ? bmpToPng(buffer).catch(() => buffer) : buffer;
}
