import fs from 'fs';

/**
 * 断片 MP4（fMP4）の目次を読む。純粋関数（`parseFmp4`）と、ファイルから箱の頭だけ読む薄い関数
 * （`readFmp4Index`）の 2 層。区間クリップ（clipArgs.ts の出力）を断片ごとに配信し、
 * フロントが MSE で追記するための目次（init の範囲・断片の範囲と開始時刻・周期・コーデック文字列）を作る。
 */

export interface ByteRange {
  offset: number;
  size: number;
}
export interface Fmp4Part extends ByteRange {
  /** 映像トラックの tfdt ÷ timescale（秒） */
  startSec: number;
}
export interface Fmp4Index {
  /** ftyp + moov */
  init: ByteRange;
  /** moof + mdat の組（出現順） */
  parts: Fmp4Part[];
  /** 映像トラックの尺（秒）= 最後の断片の tfdt + その断片のサンプル duration の合計 */
  periodSec: number;
  /** `video/mp4; codecs="avc1.PPCCLL, mp4a.40.2"`。映像が H.264(avc1/avc3) でなければ null */
  mime: string | null;
  /** trun のコンポジション時刻オフセットが 1 つでも 0 以外（B フレームあり） */
  hasBFrames: boolean;
}

interface Box {
  type: string;
  offset: number;
  size: number;
  /** ヘッダ（8 or 16 バイト）を除いた中身の開始位置 */
  body: number;
}

const BOX_HEAD_MAX = 16;

/** buf の [start, end) にある箱を順に列挙する。壊れた箱で打ち切る */
function listBoxes(buf: Buffer, start = 0, end = buf.length): Box[] {
  const boxes: Box[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    let head = 8;
    if (size === 1) {
      if (pos + BOX_HEAD_MAX > end) break;
      size = Number(buf.readBigUInt64BE(pos + 8));
      head = BOX_HEAD_MAX;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < head || pos + size > end) break;
    boxes.push({ type, offset: pos, size, body: pos + head });
    pos += size;
  }
  return boxes;
}

const child = (buf: Buffer, parent: Box, type: string) =>
  listBoxes(buf, parent.body, parent.offset + parent.size).find((b) => b.type === type);

interface VideoTrack {
  trackId: number;
  timescale: number;
  mime: string | null;
  defaultDuration: number;
}

const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');

/** moov から映像トラックの情報とコーデック文字列を読む */
function parseMoov(buf: Buffer, moov: Box): VideoTrack {
  const traks = listBoxes(buf, moov.body, moov.offset + moov.size).filter((b) => b.type === 'trak');
  let video: VideoTrack | null = null;
  let hasAudio = false;
  let audioIsAac = false;
  const trexDuration = new Map<number, number>();
  const mvex = child(buf, moov, 'mvex');
  if (mvex) {
    for (const t of listBoxes(buf, mvex.body, mvex.offset + mvex.size)) {
      // trex: version/flags(4) trackId(4) sampleDescIdx(4) defaultDuration(4)
      if (t.type === 'trex')
        trexDuration.set(buf.readUInt32BE(t.body + 4), buf.readUInt32BE(t.body + 12));
    }
  }
  for (const trak of traks) {
    const tkhd = child(buf, trak, 'tkhd');
    const mdia = child(buf, trak, 'mdia');
    const hdlr = mdia && child(buf, mdia, 'hdlr');
    const mdhd = mdia && child(buf, mdia, 'mdhd');
    if (!tkhd || !mdia || !hdlr || !mdhd) continue;
    const handler = buf.toString('latin1', hdlr.body + 8, hdlr.body + 12);
    const trackId = buf.readUInt32BE(tkhd.body + (buf[tkhd.body] === 1 ? 20 : 12));
    const stsd = (() => {
      const minf = child(buf, mdia, 'minf');
      const stbl = minf && child(buf, minf, 'stbl');
      return stbl && child(buf, stbl, 'stsd');
    })();
    // stsd: version/flags(4) entryCount(4) の後にサンプルエントリが並ぶ
    const entry = stsd ? listBoxes(buf, stsd.body + 8, stsd.offset + stsd.size)[0] : undefined;
    if (handler === 'soun') {
      hasAudio = true;
      audioIsAac = entry?.type === 'mp4a';
    } else if (handler === 'vide' && !video) {
      const timescale = buf.readUInt32BE(mdhd.body + (buf[mdhd.body] === 1 ? 20 : 12));
      let mime: string | null = null;
      if (entry && (entry.type === 'avc1' || entry.type === 'avc3')) {
        // 映像サンプルエントリは 78 バイトの固定部の後に子の箱（avcC 等）が続く
        const avcC = listBoxes(buf, entry.body + 78, entry.offset + entry.size).find(
          (b) => b.type === 'avcC'
        );
        if (avcC) {
          // avcC: configurationVersion(1) profile(1) compat(1) level(1)
          const p = avcC.body;
          mime = `${entry.type}.${hex2(buf[p + 1])}${hex2(buf[p + 2])}${hex2(buf[p + 3])}`;
        }
      }
      video = { trackId, timescale, mime, defaultDuration: trexDuration.get(trackId) ?? 0 };
    }
  }
  if (!video) throw new Error('映像トラックがありません');
  if (video.mime && hasAudio && audioIsAac) video.mime += ', mp4a.40.2';
  return video;
}

interface FragmentInfo {
  startTicks: number;
  durationTicks: number;
  hasBFrames: boolean;
}

/** moof から映像トラックの tfdt・サンプル duration 合計・B フレームの有無を読む。映像の traf が無ければ null */
function parseMoof(buf: Buffer, moof: Box, track: VideoTrack): FragmentInfo | null {
  for (const traf of listBoxes(buf, moof.body, moof.offset + moof.size)) {
    if (traf.type !== 'traf') continue;
    const sub = listBoxes(buf, traf.body, traf.offset + traf.size);
    const tfhd = sub.find((b) => b.type === 'tfhd');
    if (!tfhd || buf.readUInt32BE(tfhd.body + 4) !== track.trackId) continue;

    // tfhd: version/flags(4) trackId(4) [baseDataOffset(8)] [sampleDescIdx(4)] [defaultDuration(4)]
    const tfFlags = buf.readUInt32BE(tfhd.body) & 0xffffff;
    let p = tfhd.body + 8;
    if (tfFlags & 0x1) p += 8;
    if (tfFlags & 0x2) p += 4;
    const defaultDuration = tfFlags & 0x8 ? buf.readUInt32BE(p) : track.defaultDuration;

    const tfdt = sub.find((b) => b.type === 'tfdt');
    let startTicks = 0;
    if (tfdt) {
      startTicks =
        buf[tfdt.body] === 1
          ? Number(buf.readBigUInt64BE(tfdt.body + 4))
          : buf.readUInt32BE(tfdt.body + 4);
    }

    let durationTicks = 0;
    let hasBFrames = false;
    for (const trun of sub.filter((b) => b.type === 'trun')) {
      const version = buf[trun.body];
      const flags = buf.readUInt32BE(trun.body) & 0xffffff;
      const count = buf.readUInt32BE(trun.body + 4);
      let q = trun.body + 8;
      if (flags & 0x1) q += 4;
      if (flags & 0x4) q += 4;
      for (let i = 0; i < count; i++) {
        if (flags & 0x100) {
          durationTicks += buf.readUInt32BE(q);
          q += 4;
        } else {
          durationTicks += defaultDuration;
        }
        if (flags & 0x200) q += 4;
        if (flags & 0x400) q += 4;
        if (flags & 0x800) {
          const cto = version === 0 ? buf.readUInt32BE(q) : buf.readInt32BE(q);
          if (cto !== 0) hasBFrames = true;
          q += 4;
        }
      }
    }
    return { startTicks, durationTicks, hasBFrames };
  }
  return null;
}

/** 箱 i の中身を読める Buffer と、その Buffer 内での箱の位置 */
type BoxReader = (i: number) => { buf: Buffer; box: Box };

/** トップレベルの箱の並び（ftyp, moov, (moof, mdat)*, mfra 等）から目次を作る */
function buildIndex(boxes: Box[], read: BoxReader): Fmp4Index {
  const moovIdx = boxes.findIndex((b) => b.type === 'moov');
  if (moovIdx < 0) throw new Error('moov がありません');
  const m = read(moovIdx);
  const track = parseMoov(m.buf, m.box);
  const parts: Fmp4Part[] = [];
  let periodTicks = 0;
  let hasBFrames = false;
  for (let i = 0; i < boxes.length - 1; i++) {
    if (boxes[i].type !== 'moof' || boxes[i + 1].type !== 'mdat') continue;
    const f = read(i);
    const info = parseMoof(f.buf, f.box, track);
    if (!info) continue;
    parts.push({
      offset: boxes[i].offset,
      size: boxes[i].size + boxes[i + 1].size,
      startSec: info.startTicks / track.timescale
    });
    periodTicks = info.startTicks + info.durationTicks;
    hasBFrames ||= info.hasBFrames;
  }
  const moov = boxes[moovIdx];
  return {
    init: { offset: boxes[0].offset, size: moov.offset + moov.size - boxes[0].offset },
    parts,
    periodSec: periodTicks / track.timescale,
    mime: track.mime,
    hasBFrames
  };
}

/** ファイル全体のバイト列から目次を作る純粋関数（テスト・小さなバッファ用） */
export function parseFmp4(buf: Buffer): Fmp4Index {
  const boxes = listBoxes(buf);
  return buildIndex(boxes, (i) => ({ buf, box: boxes[i] }));
}

/**
 * ファイルから箱の頭だけ辿って目次を作る。読み込むのは各箱のヘッダと moov / moof だけで、
 * mdat 本体は読まない（区間全体をメモリに載せない）。
 */
export async function readFmp4Index(filePath: string): Promise<Fmp4Index> {
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const fileSize = (await fh.stat()).size;
    const head = Buffer.alloc(BOX_HEAD_MAX);
    const boxes: Box[] = [];
    const bodies = new Map<number, Buffer>();
    let pos = 0;
    while (pos + 8 <= fileSize) {
      const { bytesRead } = await fh.read(head, 0, BOX_HEAD_MAX, pos);
      let size = bytesRead >= 4 ? head.readUInt32BE(0) : 0;
      const type = head.toString('latin1', 4, 8);
      let headLen = 8;
      if (size === 1 && bytesRead >= BOX_HEAD_MAX) {
        size = Number(head.readBigUInt64BE(8));
        headLen = BOX_HEAD_MAX;
      } else if (size === 0) {
        size = fileSize - pos;
      }
      if (size < headLen || pos + size > fileSize) break;
      if (type === 'moov' || type === 'moof') {
        const body = Buffer.alloc(size);
        await fh.read(body, 0, size, pos);
        bodies.set(boxes.length, body);
      }
      boxes.push({ type, offset: pos, size, body: pos + headLen });
      pos += size;
    }
    return buildIndex(boxes, (i) => {
      const b = boxes[i];
      // 箱の Buffer は箱の先頭から始まるので、位置を 0 起点へ読み替える
      return {
        buf: bodies.get(i) ?? Buffer.alloc(0),
        box: { ...b, offset: 0, body: b.body - b.offset }
      };
    });
  } finally {
    await fh.close();
  }
}
