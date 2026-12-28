// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import path from 'path';
import { createDb } from '../prismaClient';
import { persistAudioFingerprints } from './persistAudioFingerprints';
import {
  AUDIO_FULL_FINGERPRINT_MAX_TRACKS,
  AUDIO_REPRESENTATIVE_LIMIT,
  FINGERPRINT_VERSION
} from '../duplicates/duplicateConstants';
import { unpackFingerprint } from '../duplicates/audioBer';

// content を無条件 deleteMany するため専用 numbered DB。persist*Fingerprints は
// 3 ファイルとも同じ形なので、共有すると並列実行で互いのデータを消し合う
const testDbPath = path.resolve(__dirname, '../../../prisma/test104.db');
const db = createDb(`file:${testDbPath}`);

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 実データ相当の 948 語。seed ごとに違う音源を模す */
const realWords = (seed: number): number[] => {
  const r = mulberry32(seed);
  return Array.from({ length: 948 }, () => (r() * 0x100000000) | 0);
};
/** 無音トラック相当（全語が同じ値に潰れる） */
const silentWords = (): number[] => new Array(948).fill(627964279);

async function makeAudio(
  files: { fileName: string; length: number | null }[],
  contentPath: string | null = 'contents/other/1'
) {
  const c = await db.content.create({
    data: { title: 'dup-audio', contentTypeId: 'voice', path: contentPath }
  });
  await db.contentFile.createMany({
    data: files.map((f, i) => ({
      contentId: c.id,
      fileIndex: i,
      fileName: f.fileName,
      length: f.length
    }))
  });
  return c.id;
}

beforeEach(async () => {
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'voice' },
    create: { id: 'voice', name: '音声作品' },
    update: {}
  });
});
afterAll(async () => {
  await db.$disconnect();
});

describe('persistAudioFingerprints', () => {
  it('トラックごとにフル指紋を保存し、代表語を索引に載せる', async () => {
    const id = await makeAudio([{ fileName: 'a.mp3', length: 300_000 }]);
    const r = await persistAudioFingerprints(db, id, '/data', async (_f, _len) => ({
      durationSec: 300,
      words: realWords(1)
    }));
    expect(r.points).toBe(AUDIO_REPRESENTATIVE_LIMIT);

    const full = await db.audioFingerprint.findMany({ where: { contentId: id } });
    expect(full).toHaveLength(1);
    expect(full[0].frameCount).toBe(948);
    // Bytes から raw 指紋へ戻せる（BER の計算に使う）
    expect(unpackFingerprint(full[0].fingerprint)).toHaveLength(948);

    const idx = await db.contentFingerprint.findMany({ where: { contentId: id } });
    expect(idx).toHaveLength(AUDIO_REPRESENTATIVE_LIMIT);
    expect(idx.every((x) => x.kind === 'audio')).toBe(true);
    expect(idx.every((x) => x.hash.length === 8)).toBe(true); // 32bit を 8 桁 hex で
  });

  it('無音トラックは保存しない（BER 0% で別作品と誤って一致する）', async () => {
    const id = await makeAudio([
      { fileName: 'silence.mp3', length: 60_000 },
      { fileName: 'song.mp3', length: 300_000 }
    ]);
    await persistAudioFingerprints(db, id, '/data', async (f) => ({
      durationSec: 100,
      words: f.endsWith('silence.mp3') ? silentWords() : realWords(2)
    }));

    const full = await db.audioFingerprint.findMany({ where: { contentId: id } });
    expect(full).toHaveLength(1);
    expect(full[0].fileIndex).toBe(1);
  });

  it('フル指紋は尺の長い順に上限まで（容量を抑える）', async () => {
    const files = Array.from({ length: 10 }, (_, i) => ({
      fileName: `t${i}.mp3`,
      length: (i + 1) * 60_000
    }));
    const id = await makeAudio(files);
    await persistAudioFingerprints(db, id, '/data', async (f) => ({
      durationSec: 100,
      words: realWords(f.length)
    }));

    const full = await db.audioFingerprint.findMany({ where: { contentId: id } });
    expect(full).toHaveLength(AUDIO_FULL_FINGERPRINT_MAX_TRACKS);
    // 尺の長い順＝ fileIndex の大きい方が残る
    expect(Math.min(...full.map((x) => x.fileIndex))).toBe(10 - AUDIO_FULL_FINGERPRINT_MAX_TRACKS);
  });

  it('fpcalc が使えないときは計算済みにしない（後から入れたら拾い直せるように）', async () => {
    const id = await makeAudio([{ fileName: 'a.mp3', length: 300_000 }]);
    const r = await persistAudioFingerprints(db, id, '/data', async () => null);
    expect(r.points).toBe(0);
    const c = await db.content.findUnique({ where: { id } });
    expect(c!.fingerprintVersion).toBeNull();
  });

  it('全トラックが無音なら計算済みにする（何度読んでも結果は変わらない）', async () => {
    const id = await makeAudio([{ fileName: 'a.mp3', length: 300_000 }]);
    const r = await persistAudioFingerprints(db, id, '/data', async () => ({
      durationSec: 100,
      words: silentWords()
    }));
    expect(r.points).toBe(0);
    const c = await db.content.findUnique({ where: { id } });
    expect(c!.fingerprintVersion).toBe(FINGERPRINT_VERSION);
  });

  it('finalize 前なら何もしない', async () => {
    const id = await makeAudio([{ fileName: 'a.mp3', length: 300_000 }], null);
    expect(
      (
        await persistAudioFingerprints(db, id, '/data', async () => ({
          durationSec: 1,
          words: realWords(3)
        }))
      ).points
    ).toBe(0);
    const c = await db.content.findUnique({ where: { id } });
    expect(c!.fingerprintVersion).toBeNull();
  });

  it('2 回呼んでも重複しない', async () => {
    const id = await makeAudio([{ fileName: 'a.mp3', length: 300_000 }]);
    const run = () =>
      persistAudioFingerprints(db, id, '/data', async () => ({
        durationSec: 100,
        words: realWords(4)
      }));
    await run();
    await run();
    expect(await db.audioFingerprint.count({ where: { contentId: id } })).toBe(1);
    expect(await db.contentFingerprint.count({ where: { contentId: id } })).toBe(
      AUDIO_REPRESENTATIVE_LIMIT
    );
  });
});
