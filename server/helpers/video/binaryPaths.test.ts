// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { resolveFfmpegPath, resolveFfprobePath } from './binaryPaths';

const missing = () => {
  throw new Error('Cannot find module');
};

describe('resolveFfmpegPath / resolveFfprobePath', () => {
  it('環境変数があればそれを使い、npm のパッケージは読み込まない（Docker のイメージには入っていない）', () => {
    expect(resolveFfmpegPath({ FFMPEG_PATH: '/usr/bin/ffmpeg' }, missing)).toBe('/usr/bin/ffmpeg');
    expect(resolveFfprobePath({ FFPROBE_PATH: '/usr/bin/ffprobe' }, missing)).toBe(
      '/usr/bin/ffprobe'
    );
  });

  it('環境変数が無ければ npm のパッケージの実行ファイルを使う', () => {
    const packages: Record<string, unknown> = {
      'ffmpeg-static': '/pkg/ffmpeg',
      '@ffprobe-installer/ffprobe': { path: '/pkg/ffprobe' }
    };
    const load = (name: string) => packages[name];
    expect(resolveFfmpegPath({}, load)).toBe('/pkg/ffmpeg');
    expect(resolveFfprobePath({}, load)).toBe('/pkg/ffprobe');
  });

  it('どちらも無ければ undefined（PATH 上のものに任せる）', () => {
    expect(resolveFfmpegPath({}, missing)).toBeUndefined();
    expect(resolveFfprobePath({}, missing)).toBeUndefined();
    // ffmpeg-static は対応しない環境で null を返す
    expect(resolveFfmpegPath({}, () => null)).toBeUndefined();
  });

  it('手元では、実際に入っているパッケージから見つかる', () => {
    expect(resolveFfmpegPath({})).toMatch(/ffmpeg/);
    expect(resolveFfprobePath({})).toMatch(/ffprobe/);
  });
});
