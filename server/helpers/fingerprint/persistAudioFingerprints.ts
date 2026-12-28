import path from 'path';
import { packFingerprint } from '../duplicates/audioBer';
import {
  AUDIO_FINGERPRINT_LENGTH_SEC,
  AUDIO_FULL_FINGERPRINT_MAX_TRACKS,
  AUDIO_REPRESENTATIVE_LIMIT,
  FINGERPRINT_VERSION
} from '../duplicates/duplicateConstants';
import { isDegenerateAudioTrack } from '../duplicates/fingerprintQuality';
import type { PrismaClient } from '../prismaClient';
import { toAbsoluteContentPath } from '../storage/contentStorage';
import { runFpcalc } from './fpcalc';
import type { FpcalcOutput } from './parseFpcalc';
import { selectAudioRepresentatives } from './audioRepresentatives';

/**
 * 音声の指紋を保存する。
 *
 * 2 段構えで持つ。候補生成用の代表語（ContentFingerprint）と、精査用のフル指紋
 * （AudioFingerprint）。フル指紋は BER を計算するのに要るが、全トラックぶん持つと
 * 容量が膨らむので尺の長い順に上限まで。
 */
export type FpcalcRunner = (filePath: string, lengthSec: number) => Promise<FpcalcOutput | null>;

export async function persistAudioFingerprints(
  db: PrismaClient,
  contentId: number,
  dataDir: string,
  run: FpcalcRunner = runFpcalc
): Promise<{ kind: 'audio'; points: number }> {
  const content = await db.content.findUnique({
    where: { id: contentId },
    select: { path: true }
  });
  if (content?.path == null) return { kind: 'audio', points: 0 };

  const files = await db.contentFile.findMany({
    where: { contentId },
    select: { fileIndex: true, fileName: true, length: true },
    orderBy: { fileIndex: 'asc' }
  });
  const usable = files.filter(
    (f): f is { fileIndex: number; fileName: string; length: number | null } => f.fileName !== null
  );

  const base = toAbsoluteContentPath(dataDir, content.path);
  const tracks: { fileIndex: number; words: number[]; durationMs: number }[] = [];
  let fpcalcRan = false;

  for (const f of usable) {
    const out = await run(path.join(base, f.fileName), AUDIO_FINGERPRINT_LENGTH_SEC);
    if (out === null) continue;
    fpcalcRan = true;
    // 無音・単調音のトラックは BER が 0% になり別作品と誤って一致するので載せない。
    // BER のしきい値では防げない
    if (isDegenerateAudioTrack(out.words).degenerate) continue;
    tracks.push({
      fileIndex: f.fileIndex,
      words: out.words,
      durationMs: f.length ?? out.durationSec * 1000
    });
  }

  // 1 度も fpcalc が動かなかった = バイナリが無い可能性が高い。ここで計算済みに
  // してしまうと、後から fpcalc を入れてもバックフィルが拾い直さない
  if (!fpcalcRan && usable.length > 0) return { kind: 'audio', points: 0 };

  const forFull = [...tracks]
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, AUDIO_FULL_FINGERPRINT_MAX_TRACKS);
  const reps = selectAudioRepresentatives(
    tracks.flatMap((t) => t.words),
    AUDIO_REPRESENTATIVE_LIMIT
  );

  await db.$transaction(async (tx) => {
    await tx.audioFingerprint.deleteMany({ where: { contentId } });
    await tx.contentFingerprint.deleteMany({ where: { contentId, kind: 'audio' } });
    if (forFull.length > 0) {
      await tx.audioFingerprint.createMany({
        data: forFull.map((t) => ({
          contentId,
          fileIndex: t.fileIndex,
          durationMs: Math.round(t.durationMs),
          frameCount: t.words.length,
          fingerprint: packFingerprint(t.words)
        }))
      });
    }
    if (reps.length > 0) {
      await tx.contentFingerprint.createMany({
        data: reps.map((w, ordinal) => ({
          contentId,
          kind: 'audio',
          ordinal,
          // 32bit を 8 桁 hex で。索引は完全一致で引くので分割しない
          hash: (w >>> 0).toString(16).padStart(8, '0')
        }))
      });
    }
    await tx.content.update({
      where: { id: contentId },
      data: { fingerprintVersion: FINGERPRINT_VERSION, fingerprintedAt: new Date() }
    });
  });

  return { kind: 'audio', points: reps.length };
}
