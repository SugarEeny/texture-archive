// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { parseFmp4, readFmp4Index } from './fmp4Index';

// --- 合成用の箱の組み立て補助 ---
const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
};
const i32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n);
  return b;
};
const box = (type: string, ...body: Buffer[]) => {
  const payload = Buffer.concat(body);
  return Buffer.concat([u32(8 + payload.length), Buffer.from(type, 'latin1'), payload]);
};
const full = (type: string, flags: number, ...body: Buffer[]) => box(type, u32(flags), ...body);

interface TrackOpt {
  id: number;
  handler: 'vide' | 'soun';
  timescale: number;
  entry: Buffer;
}
const avcEntry = (type: string, profile: number, compat: number, level: number) =>
  box(type, Buffer.alloc(78), box('avcC', Buffer.from([1, profile, compat, level, 0xff, 0xe1])));
const mp4aEntry = () => box('mp4a', Buffer.alloc(28));

const trak = (o: TrackOpt) =>
  box(
    'trak',
    full('tkhd', 0, Buffer.alloc(8), u32(o.id)),
    box(
      'mdia',
      full('mdhd', 0, Buffer.alloc(8), u32(o.timescale)),
      full('hdlr', 0, Buffer.alloc(4), Buffer.from(o.handler, 'latin1')),
      box('minf', box('stbl', full('stsd', 0, u32(1), o.entry)))
    )
  );

const moov = (tracks: TrackOpt[], trexDuration = 0) =>
  box(
    'moov',
    ...tracks.map(trak),
    box('mvex', ...tracks.map((t) => full('trex', 0, u32(t.id), u32(1), u32(trexDuration))))
  );

interface Sample {
  duration?: number;
  cto?: number;
}
/** trun のフラグ: 0x100 duration / 0x200 size / 0x800 cto */
const traf = (
  trackId: number,
  tfdt: number,
  samples: Sample[],
  opt: { tfhdDuration?: number } = {}
) => {
  const hasDur = samples.every((s) => s.duration !== undefined);
  const hasCto = samples.some((s) => s.cto !== undefined);
  const flags = (hasDur ? 0x100 : 0) | 0x200 | (hasCto ? 0x800 : 0);
  const rows = samples.map((s) =>
    Buffer.concat([
      hasDur ? u32(s.duration!) : Buffer.alloc(0),
      u32(100),
      hasCto ? i32(s.cto ?? 0) : Buffer.alloc(0)
    ])
  );
  return box(
    'traf',
    opt.tfhdDuration !== undefined
      ? full('tfhd', 0x8, u32(trackId), u32(opt.tfhdDuration))
      : full('tfhd', 0, u32(trackId)),
    full('tfdt', 0, u32(tfdt)),
    // version 1 のとき cto は符号付き
    box(
      'trun',
      Buffer.from([hasCto ? 1 : 0, 0, (flags >> 8) & 0xff, flags & 0xff]),
      u32(samples.length),
      ...rows
    )
  );
};
const fragment = (...trafs: Buffer[]) => [
  box('moof', full('mfhd', 0, u32(1)), ...trafs),
  box('mdat', Buffer.alloc(50))
];

const VIDEO: TrackOpt = {
  id: 1,
  handler: 'vide',
  timescale: 15360,
  entry: avcEntry('avc1', 0x64, 0x00, 0x1f)
};
const AUDIO: TrackOpt = { id: 2, handler: 'soun', timescale: 44100, entry: mp4aEntry() };
const ftyp = () => box('ftyp', Buffer.from('isom', 'latin1'), u32(0));

const video = (tfdt: number, n: number, dur = 512, cto?: number) =>
  traf(
    1,
    tfdt,
    Array.from({ length: n }, () => ({ duration: dur, cto }))
  );

describe('parseFmp4', () => {
  const build = (tracks = [VIDEO, AUDIO], extra: Buffer[] = []) => {
    const head = Buffer.concat([ftyp(), moov(tracks)]);
    const f1 = fragment(video(0, 15), traf(2, 0, [{ duration: 1024 }]));
    const f2 = fragment(video(7680, 15), traf(2, 22050, [{ duration: 1024 }]));
    return { head, f1, f2, buf: Buffer.concat([head, ...f1, ...f2, ...extra]) };
  };

  it('init は ftyp+moov の範囲、parts は moof+mdat の組の範囲を返す', () => {
    const { head, f1, f2, buf } = build();
    const idx = parseFmp4(buf);
    expect(idx.init).toEqual({ offset: 0, size: head.length });
    const size1 = f1[0].length + f1[1].length;
    expect(idx.parts).toEqual([
      { offset: head.length, size: size1, startSec: 0 },
      { offset: head.length + size1, size: f2[0].length + f2[1].length, startSec: 0.5 }
    ]);
  });

  it('startSec は映像トラックの tfdt ÷ mdhd の timescale（音声の tfdt は使わない）', () => {
    const idx = parseFmp4(build().buf);
    expect(idx.parts.map((p) => p.startSec)).toEqual([0, 7680 / 15360]);
  });

  it('periodSec は最後の断片の tfdt + サンプル duration の合計', () => {
    const idx = parseFmp4(build().buf);
    expect(idx.periodSec).toBeCloseTo((7680 + 15 * 512) / 15360, 9);
  });

  it('サンプルに duration が無ければ tfhd → trex の既定値を使う', () => {
    const head = Buffer.concat([ftyp(), moov([VIDEO], 256)]);
    const trafNoDur = traf(1, 0, [{}, {}, {}]);
    const trafTfhd = traf(1, 768, [{}, {}], { tfhdDuration: 1000 });
    const buf = Buffer.concat([head, ...fragment(trafNoDur), ...fragment(trafTfhd)]);
    expect(parseFmp4(buf).periodSec).toBeCloseTo((768 + 2000) / 15360, 9);
    const only = Buffer.concat([head, ...fragment(trafNoDur)]);
    expect(parseFmp4(only).periodSec).toBeCloseTo((3 * 256) / 15360, 9);
  });

  it('mime は avc1.PPCCLL（16 進 2 桁・大文字）+ 音声があれば mp4a.40.2', () => {
    expect(parseFmp4(build().buf).mime).toBe('avc1.64001F, mp4a.40.2');
  });

  it('音声トラックが無ければ映像だけ', () => {
    expect(parseFmp4(build([VIDEO]).buf).mime).toBe('avc1.64001F');
  });

  it('映像が H.264 でなければ mime は null', () => {
    const hevc: TrackOpt = { ...VIDEO, entry: box('hvc1', Buffer.alloc(78)) };
    expect(parseFmp4(build([hevc, AUDIO]).buf).mime).toBeNull();
  });

  it('映像トラックが無ければエラー', () => {
    expect(() => parseFmp4(Buffer.concat([ftyp(), moov([AUDIO])]))).toThrow();
  });

  it('B フレーム無し（cto が全て 0 / 無し）は hasBFrames=false', () => {
    expect(parseFmp4(build().buf).hasBFrames).toBe(false);
    const head = Buffer.concat([ftyp(), moov([VIDEO])]);
    const zero = Buffer.concat([head, ...fragment(video(0, 3, 512, 0))]);
    expect(parseFmp4(zero).hasBFrames).toBe(false);
  });

  it('cto が 1 つでも 0 以外（負も含む）なら hasBFrames=true', () => {
    const head = Buffer.concat([ftyp(), moov([VIDEO])]);
    const t = traf(1, 0, [
      { duration: 512, cto: 0 },
      { duration: 512, cto: -1024 }
    ]);
    expect(parseFmp4(Buffer.concat([head, ...fragment(t)])).hasBFrames).toBe(true);
  });

  it('末尾の mfra など他の箱は読み飛ばす', () => {
    const { buf: plain } = build();
    const withMfra = build(undefined, [box('mfra', box('mfro', Buffer.alloc(8)))]).buf;
    expect(parseFmp4(withMfra)).toEqual(parseFmp4(plain));
    expect(parseFmp4(withMfra).parts).toHaveLength(2);
  });
});

describe('readFmp4Index', () => {
  let dir = '';
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    dir = '';
  });

  it('ファイルから読んでも parseFmp4 と同じ目次になる', async () => {
    const head = Buffer.concat([ftyp(), moov([VIDEO, AUDIO])]);
    const buf = Buffer.concat([
      head,
      ...fragment(video(0, 15)),
      ...fragment(video(7680, 15)),
      box('mfra', Buffer.alloc(16))
    ]);
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fmp4idx-'));
    const file = path.join(dir, 'c.mp4');
    fs.writeFileSync(file, buf);
    expect(await readFmp4Index(file)).toEqual(parseFmp4(buf));
  });

  it('moov が無いファイルはエラー', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fmp4idx-'));
    const file = path.join(dir, 'bad.mp4');
    fs.writeFileSync(file, ftyp());
    await expect(readFmp4Index(file)).rejects.toThrow();
  });
});
