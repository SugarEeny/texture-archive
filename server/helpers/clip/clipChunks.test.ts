// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { findClipSqliteChunk } from './clipChunks';
import { RenderedImageError } from '../renderedImage/renderedImageError';
import {
  buildClipFile,
  buildClipChunk,
  buildClipChunkWithOversizedLength
} from '../../test/fixtures/clipFixtures';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-clipchunks-test-'));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

async function writeClip(buffer: Buffer): Promise<string> {
  const filePath = path.join(tmpDir, 'sample.clip');
  await fs.writeFile(filePath, buffer);
  return filePath;
}

describe('findClipSqliteChunk', () => {
  it('CHNKSQLi の本体を返す（間の Exta チャンクは読み飛ばす）', async () => {
    const sqliteBody = Buffer.from('sqlite-body-marker', 'ascii');
    const filePath = await writeClip(
      buildClipFile({
        chunks: [
          buildClipChunk('Head', Buffer.alloc(40)),
          buildClipChunk(
            'Exta',
            Buffer.from('this chunk should be skipped over entirely', 'ascii')
          ),
          buildClipChunk('SQLi', sqliteBody),
          buildClipChunk('Foot', Buffer.alloc(0))
        ]
      })
    );

    const result = await findClipSqliteChunk(filePath);

    expect(result.equals(sqliteBody)).toBe(true);
  });

  it('CSFCHUNK で始まらない場合は corrupt', async () => {
    const filePath = await writeClip(
      buildClipFile({
        corruptMagic: true,
        chunks: [buildClipChunk('SQLi', Buffer.from('x', 'ascii'))]
      })
    );

    await expect(findClipSqliteChunk(filePath)).rejects.toMatchObject({
      reason: 'corrupt'
    });
    await expect(findClipSqliteChunk(filePath)).rejects.toBeInstanceOf(RenderedImageError);
  });

  it('チャンクの本体長がファイル末尾を越える場合は corrupt', async () => {
    const filePath = await writeClip(
      buildClipFile({
        chunks: [buildClipChunkWithOversizedLength('SQLi', Buffer.from('short', 'ascii'), 10_000)]
      })
    );

    await expect(findClipSqliteChunk(filePath)).rejects.toMatchObject({
      reason: 'corrupt'
    });
  });

  it('CHNKSQLi が無い場合は no-preview', async () => {
    const filePath = await writeClip(
      buildClipFile({
        chunks: [buildClipChunk('Head', Buffer.alloc(8)), buildClipChunk('Foot', Buffer.alloc(0))]
      })
    );

    await expect(findClipSqliteChunk(filePath)).rejects.toMatchObject({
      reason: 'no-preview'
    });
  });

  it('SQLi 本体が上限を超える場合は too-large', async () => {
    const filePath = await writeClip(
      buildClipFile({
        chunks: [buildClipChunk('SQLi', Buffer.alloc(20))]
      })
    );

    await expect(findClipSqliteChunk(filePath, { maxBytes: 10 })).rejects.toMatchObject({
      reason: 'too-large'
    });
  });
});
