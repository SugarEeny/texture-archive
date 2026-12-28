/**
 * seed の「その他ファイル」（ゲーム風の画像以外入り zip）用 zip 生成。
 * readme.txt と、seed から決定的に作ったバイト列（store）を詰める。日時は固定。
 */
import { ZipArchive } from 'archiver';
import { createRandom } from './seedRandom';

export interface GameZipInput {
  title: string;
  sizeBytes: number;
  seed: string;
}

const FIXED_DATE = new Date('2020-01-01T00:00:00Z');

function deterministicBytes(seed: string, size: number): Buffer {
  const random = createRandom(seed);
  const buf = Buffer.alloc(size);
  for (let i = 0; i < size; i++) buf[i] = Math.floor(random() * 256);
  return buf;
}

export function buildGameZip(input: GameZipInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const archive = new ZipArchive();
    const chunks: Buffer[] = [];
    archive.on('data', (chunk: Buffer) => chunks.push(chunk));
    archive.on('end', () => resolve(Buffer.concat(chunks)));
    archive.on('error', reject);
    const readme = `${input.title}\n\nこれは seed の検証用ダミーファイルです。\n実際のゲームではありません。\n`;
    archive.append(readme, { name: 'readme.txt', date: FIXED_DATE });
    const dataSize = Math.max(0, input.sizeBytes - Buffer.byteLength(readme));
    archive.append(deterministicBytes(`${input.seed}#data`, dataSize), {
      name: 'data/game.bin',
      date: FIXED_DATE,
      store: true
    });
    void archive.finalize();
  });
}
