import * as fs from 'fs';
import type { Writable } from 'stream';
import { pipeline } from 'stream/promises';

/**
 * 無圧縮(store)専用の最小 ZIP ライター。
 *
 * ダウンロード配信では `Content-Length` を先に出したいので、
 * **出力バイト数を1バイトの誤差もなく事前計算できる**ことが必須要件になる。
 * 既存の `archiver`（cbzArchiver.ts で使用）は data descriptor や zip64 の付与条件が
 * 内部実装依存で、サイズを外から予測できないためここでは使わない。
 *
 * 予測可能にするための取り決め（条件分岐を一切作らない）:
 * - 圧縮方式は store(0) 固定。データはそのまま流すので入力サイズ = 出力サイズ
 * - **常に zip64 形式**で書く。4GB 超の動画作品が普通にあるため、
 *   「大きい時だけ zip64」にすると分岐でサイズ計算が壊れる
 * - CRC32 はストリーム中に計算して **data descriptor**（汎用フラグ bit 3）で後置する。
 *   これがないと CRC を得るためにファイルを2回読むことになる（4GB なら 8GB の I/O）
 * - ファイル名は UTF-8（bit 11）＋ NFC 正規化
 *
 * この取り決めの結果、1エントリあたりのオーバーヘッドは常に
 * `148 + ファイル名のバイト長 × 2`、末尾の固定部は常に 98 バイトになる。
 */

export interface StoreZipEntry {
  /** zip 内のパス（`/` 区切り） */
  name: string;
  absolutePath: string;
  size: number;
}

const LOCAL_HEADER_SIZE = 30;
const ZIP64_LOCAL_EXTRA_SIZE = 20;
const DATA_DESCRIPTOR_SIZE = 24;
const CENTRAL_HEADER_SIZE = 46;
const ZIP64_CENTRAL_EXTRA_SIZE = 28;
const ZIP64_EOCD_SIZE = 56;
const ZIP64_LOCATOR_SIZE = 20;
const EOCD_SIZE = 22;

/** エントリ1件あたりの固定オーバーヘッド（ファイル名とデータ本体を除く） */
const PER_ENTRY_OVERHEAD =
  LOCAL_HEADER_SIZE +
  ZIP64_LOCAL_EXTRA_SIZE +
  DATA_DESCRIPTOR_SIZE +
  CENTRAL_HEADER_SIZE +
  ZIP64_CENTRAL_EXTRA_SIZE;

/** 末尾の固定部（zip64 EOCD + ロケータ + EOCD） */
const TRAILER_SIZE = ZIP64_EOCD_SIZE + ZIP64_LOCATOR_SIZE + EOCD_SIZE;

const SIG_LOCAL = 0x04034b50;
const SIG_DATA_DESCRIPTOR = 0x08074b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_EOCD = 0x06054b50;

/** zip64 で実値を extra field 側に置くときの番兵 */
const MAX_U32 = 0xffffffff;
const MAX_U16 = 0xffff;

/** zip64 を要求するバージョン(4.5) */
const VERSION_ZIP64 = 45;
/** bit 3: data descriptor / bit 11: UTF-8 ファイル名 */
const FLAGS = 0x0808;

/** ファイル名は必ず NFC に寄せる（macOS 由来の NFD をそのまま入れない） */
function encodeName(name: string): Buffer {
  return Buffer.from(name.normalize('NFC'), 'utf8');
}

/**
 * 生成される zip の総バイト数。`writeStoreZip` の出力と厳密に一致する。
 * 一致が崩れると `Content-Length` と実データがずれて転送が壊れるため、
 * テストで実出力と突き合わせている。
 */
export function calcStoreZipSize(entries: { name: string; size: number }[]): number {
  let total = TRAILER_SIZE;
  for (const entry of entries) {
    total += PER_ENTRY_OVERHEAD + encodeName(entry.name).byteLength * 2 + entry.size;
  }
  return total;
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();

function crc32Update(crc: number, buf: Buffer): number {
  let c = crc;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return c;
}

/** DOS 形式の日時。1980-01-01 00:00:00 固定（サイズに影響しない領域なので決め打ちでよい） */
const DOS_TIME = 0;
const DOS_DATE = 0x0021;

function buildLocalHeader(nameBuf: Buffer, size: number): Buffer {
  const head = Buffer.alloc(LOCAL_HEADER_SIZE);
  head.writeUInt32LE(SIG_LOCAL, 0);
  head.writeUInt16LE(VERSION_ZIP64, 4);
  head.writeUInt16LE(FLAGS, 6);
  head.writeUInt16LE(0, 8); // store
  head.writeUInt16LE(DOS_TIME, 10);
  head.writeUInt16LE(DOS_DATE, 12);
  head.writeUInt32LE(0, 14); // CRC は data descriptor 側
  head.writeUInt32LE(MAX_U32, 18); // 圧縮後サイズ → zip64 extra へ
  head.writeUInt32LE(MAX_U32, 22); // 圧縮前サイズ → zip64 extra へ
  head.writeUInt16LE(nameBuf.byteLength, 26);
  head.writeUInt16LE(ZIP64_LOCAL_EXTRA_SIZE, 28);

  const extra = Buffer.alloc(ZIP64_LOCAL_EXTRA_SIZE);
  extra.writeUInt16LE(0x0001, 0);
  extra.writeUInt16LE(ZIP64_LOCAL_EXTRA_SIZE - 4, 2);
  extra.writeBigUInt64LE(BigInt(size), 4); // 圧縮前
  extra.writeBigUInt64LE(BigInt(size), 12); // 圧縮後（store なので同値）

  return Buffer.concat([head, nameBuf, extra]);
}

function buildDataDescriptor(crc: number, size: number): Buffer {
  const buf = Buffer.alloc(DATA_DESCRIPTOR_SIZE);
  buf.writeUInt32LE(SIG_DATA_DESCRIPTOR, 0);
  buf.writeUInt32LE(crc >>> 0, 4);
  buf.writeBigUInt64LE(BigInt(size), 8);
  buf.writeBigUInt64LE(BigInt(size), 16);
  return buf;
}

function buildCentralHeader(
  nameBuf: Buffer,
  size: number,
  crc: number,
  localOffset: number
): Buffer {
  const head = Buffer.alloc(CENTRAL_HEADER_SIZE);
  head.writeUInt32LE(SIG_CENTRAL, 0);
  head.writeUInt16LE(VERSION_ZIP64, 4);
  head.writeUInt16LE(VERSION_ZIP64, 6);
  head.writeUInt16LE(FLAGS, 8);
  head.writeUInt16LE(0, 10); // store
  head.writeUInt16LE(DOS_TIME, 12);
  head.writeUInt16LE(DOS_DATE, 14);
  head.writeUInt32LE(crc >>> 0, 16);
  head.writeUInt32LE(MAX_U32, 20);
  head.writeUInt32LE(MAX_U32, 24);
  head.writeUInt16LE(nameBuf.byteLength, 28);
  head.writeUInt16LE(ZIP64_CENTRAL_EXTRA_SIZE, 30);
  head.writeUInt16LE(0, 32); // コメント長
  head.writeUInt16LE(0, 34); // 開始ディスク
  head.writeUInt16LE(0, 36); // 内部属性
  head.writeUInt32LE(0, 38); // 外部属性
  head.writeUInt32LE(MAX_U32, 42); // ローカルヘッダ位置 → zip64 extra へ

  const extra = Buffer.alloc(ZIP64_CENTRAL_EXTRA_SIZE);
  extra.writeUInt16LE(0x0001, 0);
  extra.writeUInt16LE(ZIP64_CENTRAL_EXTRA_SIZE - 4, 2);
  extra.writeBigUInt64LE(BigInt(size), 4);
  extra.writeBigUInt64LE(BigInt(size), 12);
  extra.writeBigUInt64LE(BigInt(localOffset), 20);

  return Buffer.concat([head, nameBuf, extra]);
}

function buildTrailer(count: number, centralSize: number, centralOffset: number): Buffer {
  const zip64Eocd = Buffer.alloc(ZIP64_EOCD_SIZE);
  zip64Eocd.writeUInt32LE(SIG_ZIP64_EOCD, 0);
  zip64Eocd.writeBigUInt64LE(BigInt(ZIP64_EOCD_SIZE - 12), 4); // この位置以降のサイズ
  zip64Eocd.writeUInt16LE(VERSION_ZIP64, 12);
  zip64Eocd.writeUInt16LE(VERSION_ZIP64, 14);
  zip64Eocd.writeUInt32LE(0, 16); // ディスク番号
  zip64Eocd.writeUInt32LE(0, 20); // 中央ディレクトリのあるディスク
  zip64Eocd.writeBigUInt64LE(BigInt(count), 24);
  zip64Eocd.writeBigUInt64LE(BigInt(count), 32);
  zip64Eocd.writeBigUInt64LE(BigInt(centralSize), 40);
  zip64Eocd.writeBigUInt64LE(BigInt(centralOffset), 48);

  const locator = Buffer.alloc(ZIP64_LOCATOR_SIZE);
  locator.writeUInt32LE(SIG_ZIP64_LOCATOR, 0);
  locator.writeUInt32LE(0, 4);
  locator.writeBigUInt64LE(BigInt(centralOffset + centralSize), 8);
  locator.writeUInt32LE(1, 16); // 総ディスク数

  const eocd = Buffer.alloc(EOCD_SIZE);
  eocd.writeUInt32LE(SIG_EOCD, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(Math.min(count, MAX_U16), 8);
  eocd.writeUInt16LE(Math.min(count, MAX_U16), 10);
  eocd.writeUInt32LE(MAX_U32, 12);
  eocd.writeUInt32LE(MAX_U32, 16);
  eocd.writeUInt16LE(0, 20); // コメント長

  return Buffer.concat([zip64Eocd, locator, eocd]);
}

/** バックプレッシャーを尊重して1チャンク書く */
function write(out: Writable, buf: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    out.write(buf, (err) => (err ? reject(err) : resolve()));
  });
}

/**
 * entries を store zip として out に流す。
 * 出力バイト数は `calcStoreZipSize(entries)` と厳密に一致する。
 *
 * `size` は呼び出し側が stat 済みの値を渡す。ここで stat し直さないのは、
 * Content-Length を出した後にサイズが変わるとレスポンスが壊れるため、
 * 「サイズを確定させた時点の値」を一貫して使う必要があるから。
 */
export async function writeStoreZip(out: Writable, entries: StoreZipEntry[]): Promise<void> {
  const central: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = encodeName(entry.name);
    const localOffset = offset;

    const header = buildLocalHeader(nameBuf, entry.size);
    await write(out, header);
    offset += header.byteLength;

    let crc = 0xffffffff;
    let written = 0;
    await pipeline(
      fs.createReadStream(entry.absolutePath),
      async function* (source: AsyncIterable<Buffer>) {
        for await (const chunk of source) {
          crc = crc32Update(crc, chunk);
          written += chunk.byteLength;
          yield chunk;
        }
      },
      out,
      { end: false }
    );
    if (written !== entry.size) {
      // Content-Length と実データがずれた状態。ここで気付かないと転送が黙って壊れる
      throw new Error(
        `store zip: サイズ不一致 (${entry.name}: 宣言 ${entry.size} / 実際 ${written})`
      );
    }
    offset += entry.size;

    const finalCrc = (crc ^ 0xffffffff) >>> 0;
    const descriptor = buildDataDescriptor(finalCrc, entry.size);
    await write(out, descriptor);
    offset += descriptor.byteLength;

    central.push(buildCentralHeader(nameBuf, entry.size, finalCrc, localOffset));
  }

  const centralOffset = offset;
  const centralBuf = Buffer.concat(central);
  await write(out, centralBuf);
  await write(out, buildTrailer(entries.length, centralBuf.byteLength, centralOffset));
}
