// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildMediaPlaylist, buildMasterPlaylist, hlsCodecsAttribute } from './hlsPlaylist';

describe('buildMediaPlaylist', () => {
  it('10秒・4秒区切り → 3セグメント(4,4,2)・fMP4・VOD', () => {
    const pl = buildMediaPlaylist({ durationMs: 10000, segmentSeconds: 4 });
    expect(pl).toContain('#EXTM3U');
    expect(pl).toContain('#EXT-X-VERSION:7');
    expect(pl).toContain('#EXT-X-TARGETDURATION:4');
    expect(pl).toContain('#EXT-X-PLAYLIST-TYPE:VOD');
    expect(pl).toContain('#EXT-X-MAP:URI="init.mp4"');
    expect(pl).toContain('#EXTINF:4.000000,\nseg_0.m4s');
    expect(pl).toContain('#EXTINF:4.000000,\nseg_1.m4s');
    expect(pl).toContain('#EXTINF:2.000000,\nseg_2.m4s');
    expect(pl.trimEnd().endsWith('#EXT-X-ENDLIST')).toBe(true);
  });

  it('割り切れる長さ（8秒/4秒）→ 2セグメント(4,4)', () => {
    const pl = buildMediaPlaylist({ durationMs: 8000, segmentSeconds: 4 });
    const segs = pl.match(/seg_\d+\.m4s/g) ?? [];
    expect(segs).toEqual(['seg_0.m4s', 'seg_1.m4s']);
  });

  it('セグメント長未満（2秒/4秒）→ 1セグメント', () => {
    const pl = buildMediaPlaylist({ durationMs: 2000, segmentSeconds: 4 });
    expect(pl.match(/seg_\d+\.m4s/g)).toEqual(['seg_0.m4s']);
    expect(pl).toContain('#EXTINF:2.000000,');
  });
});

describe('buildMasterPlaylist', () => {
  it('帯域・コーデック・解像度を含む EXT-X-STREAM-INF とメディアURIを出力', () => {
    const pl = buildMasterPlaylist({
      mediaUri: 'media.m3u8',
      bandwidth: 3_000_000,
      codecs: 'avc1.640028,mp4a.40.2',
      width: 1280,
      height: 720
    });
    expect(pl).toContain('#EXTM3U');
    expect(pl).toContain('BANDWIDTH=3000000');
    expect(pl).toContain('CODECS="avc1.640028,mp4a.40.2"');
    expect(pl).toContain('RESOLUTION=1280x720');
    expect(pl.trimEnd().endsWith('media.m3u8')).toBe(true);
  });

  it('解像度未指定なら RESOLUTION を出さない', () => {
    const pl = buildMasterPlaylist({ mediaUri: 'media.m3u8', bandwidth: 1000 });
    expect(pl).not.toContain('RESOLUTION=');
  });
});

describe('hlsCodecsAttribute', () => {
  it('h264 は avc1 + aac', () => {
    expect(hlsCodecsAttribute('h264')).toBe('avc1.640028,mp4a.40.2');
  });
  it('hevc は hvc1 系', () => {
    expect(hlsCodecsAttribute('hevc')).toMatch(/^hvc1\./);
  });
  it('av1 は av01 系', () => {
    expect(hlsCodecsAttribute('av1')).toMatch(/^av01\./);
  });
});
