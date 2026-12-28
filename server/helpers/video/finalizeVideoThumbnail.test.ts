// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { execFileSync } from 'child_process';
import ffmpegPath from 'ffmpeg-static';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createTestDb } from '../../test/createTestApp';
import { generateVideoThumbnailIfMissing, pickFrameMs } from './finalizeVideoThumbnail';

// content を deleteMany するので専用 DB
const db = createTestDb('test157.db');

let dataDir: string;

beforeAll(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'finalize_video_thumb_test_'));
  const clipDir = path.join(dataDir, 'clip');
  fs.mkdirSync(clipDir, { recursive: true });
  // 不具合の再現元と同じ H.264 + AAC の mkv を作る（ブラウザが読めなくても ffmpeg なら読める経路の確認）
  execFileSync(
    ffmpegPath as string,
    [
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=1:size=320x240:rate=30',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=8000:cl=mono',
      '-t',
      '1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-y',
      path.join(clipDir, 'episode.mkv')
    ],
    { stdio: 'ignore' }
  );
  fs.writeFileSync(path.join(clipDir, 'broken.mkv'), Buffer.from('not a video'));
});

afterAll(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

beforeEach(async () => {
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'video' },
    create: { id: 'video', name: '動画' },
    update: {}
  });
});

async function createVideoContent(fileName: string, thumbnailPath: string | null = null) {
  const content = await db.content.create({
    data: {
      title: 'テスト動画',
      contentTypeId: 'video',
      path: 'clip',
      thumbnailPath,
      contentFiles: { create: [{ fileIndex: 0, fileName, length: 1000 }] }
    }
  });
  return content.id;
}

describe('pickFrameMs', () => {
  it('長い動画は作品追加画面の既定と同じ 3 秒地点', () => {
    expect(pickFrameMs(133_033)).toBe(3000);
  });

  it('短い動画は尺の半分に寄せる（尺を超えると ffmpeg が 0 バイトを返す）', () => {
    expect(pickFrameMs(1000)).toBe(500);
  });

  it('尺が分からなければ先頭', () => {
    expect(pickFrameMs(null)).toBe(0);
  });
});

describe('generateVideoThumbnailIfMissing', () => {
  it('サムネ未設定の mkv 作品に先頭の動画のフレームから webp サムネを作り DB に記録する', async () => {
    const contentId = await createVideoContent('episode.mkv');
    const onThumbnail = vi.fn();

    await generateVideoThumbnailIfMissing({
      db,
      dataDir,
      contentId,
      existingThumbnailPath: null,
      onThumbnail
    });

    const { thumbnailPath } = await db.content.findUniqueOrThrow({ where: { id: contentId } });
    expect(thumbnailPath).toMatch(/\/\.meta\/thumbnail\.webp$/);
    const webp = fs.readFileSync(path.join(dataDir, thumbnailPath as string));
    expect(webp.subarray(0, 4).toString()).toBe('RIFF');
    expect(webp.subarray(8, 12).toString()).toBe('WEBP');
    // finalize の進捗表示に「サムネイル生成中」を出すため
    expect(onThumbnail).toHaveBeenCalledTimes(1);
  });

  it('サムネが既にあれば何もしない（ユーザーが選んだサムネを上書きしない）', async () => {
    const contentId = await createVideoContent('episode.mkv', 'contents/x/.meta/thumbnail.jpg');
    const onThumbnail = vi.fn();

    await generateVideoThumbnailIfMissing({
      db,
      dataDir,
      contentId,
      existingThumbnailPath: 'contents/x/.meta/thumbnail.jpg',
      onThumbnail
    });

    const { thumbnailPath } = await db.content.findUniqueOrThrow({ where: { id: contentId } });
    expect(thumbnailPath).toBe('contents/x/.meta/thumbnail.jpg');
    expect(onThumbnail).not.toHaveBeenCalled();
  });

  it('動画を読めなくても例外を投げず、サムネは未設定のまま（登録を止めない）', async () => {
    const contentId = await createVideoContent('broken.mkv');

    await expect(
      generateVideoThumbnailIfMissing({ db, dataDir, contentId, existingThumbnailPath: null })
    ).resolves.toBeUndefined();

    const { thumbnailPath } = await db.content.findUniqueOrThrow({ where: { id: contentId } });
    expect(thumbnailPath).toBeNull();
  });
});
