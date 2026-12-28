// .clip（CLIP STUDIO PAINT）ファイルのテスト用フィクスチャ組み立て。
// 実ファイルの構造: 先頭 `CSFCHUNK` + u64 BE 全長 + u64 BE 先頭チャンク位置（実物は 24）。
// 以降 `CHNK` + 4 文字種別（計 8B）+ u64 BE 本体長 + 本体 の列。
// CanvasPreview テーブル（_PW_ID, ImageData, ImageWidth, ImageHeight）を持つ SQLite を
// better-sqlite3 のメモリ DB で作って serialize() し、CHNKSQLi の本体として埋め込む。
import Database from 'better-sqlite3';

const CLIP_MAGIC = Buffer.from('CSFCHUNK', 'ascii');
const CLIP_HEADER_LENGTH = 24;
const CHUNK_HEADER_LENGTH = 16;
export const DEFAULT_FIRST_CHUNK_OFFSET = CLIP_HEADER_LENGTH;

export interface CanvasPreviewRowFixture {
  pwId: number;
  imageData: Buffer;
  imageWidth: number;
  imageHeight: number;
}

/** CanvasPreview テーブルに指定行を入れた SQLite を組み立て、serialize() したバッファを返す */
export function buildCanvasPreviewSqlite(rows: CanvasPreviewRowFixture[]): Buffer {
  const db = new Database(':memory:');
  try {
    db.exec(
      'CREATE TABLE CanvasPreview (_PW_ID INTEGER PRIMARY KEY, ImageData BLOB, ImageWidth INTEGER, ImageHeight INTEGER)'
    );
    const insert = db.prepare(
      'INSERT INTO CanvasPreview (_PW_ID, ImageData, ImageWidth, ImageHeight) VALUES (?, ?, ?, ?)'
    );
    for (const row of rows) {
      insert.run(row.pwId, row.imageData, row.imageWidth, row.imageHeight);
    }
    return db.serialize();
  } finally {
    db.close();
  }
}

/** CanvasPreview テーブルを持たない SQLite（テーブル無しケースの検証用） */
export function buildSqliteWithoutCanvasPreviewTable(): Buffer {
  const db = new Database(':memory:');
  try {
    db.exec('CREATE TABLE Dummy (id INTEGER PRIMARY KEY)');
    return db.serialize();
  } finally {
    db.close();
  }
}

/** `CHNK` + 4 文字種別 + u64 BE 本体長 + 本体 の 1 チャンクを組み立てる */
export function buildClipChunk(type: string, body: Buffer): Buffer {
  if (type.length !== 4) throw new Error('chunk type は 4 文字で指定する');
  const header = Buffer.alloc(CHUNK_HEADER_LENGTH);
  header.write('CHNK', 0, 'ascii');
  header.write(type, 4, 'ascii');
  header.writeBigUInt64BE(BigInt(body.length), 8);
  return Buffer.concat([header, body]);
}

/**
 * 「本体長は書いたが実際にはそこまで書かない」チャンクを作る
 * （末尾を越える検査のためのフィクスチャ専用。本体は指定バッファそのままだが、
 * declaredBodyLength を実長より大きく偽装する）
 */
export function buildClipChunkWithOversizedLength(
  type: string,
  body: Buffer,
  declaredBodyLength: number
): Buffer {
  if (type.length !== 4) throw new Error('chunk type は 4 文字で指定する');
  const header = Buffer.alloc(CHUNK_HEADER_LENGTH);
  header.write('CHNK', 0, 'ascii');
  header.write(type, 4, 'ascii');
  header.writeBigUInt64BE(BigInt(declaredBodyLength), 8);
  return Buffer.concat([header, body]);
}

export interface BuildClipFileOptions {
  /** buildClipChunk / buildClipChunkWithOversizedLength で作ったチャンクを順に並べる */
  chunks: Buffer[];
  /** テスト用: 先頭マジックを壊す */
  corruptMagic?: boolean;
  /** テスト用: 先頭チャンク位置フィールドを上書きする（既定 24） */
  firstChunkOffsetOverride?: number;
}

/** .clip ファイル全体（見出し + チャンク列）のバッファを組み立てる */
export function buildClipFile(options: BuildClipFileOptions): Buffer {
  const chunkBytes = Buffer.concat(options.chunks);
  const firstChunkOffset = options.firstChunkOffsetOverride ?? DEFAULT_FIRST_CHUNK_OFFSET;
  const totalLength = CLIP_HEADER_LENGTH + chunkBytes.length;

  const header = Buffer.alloc(CLIP_HEADER_LENGTH);
  const magic = options.corruptMagic ? Buffer.from('XSFCHUNK', 'ascii') : CLIP_MAGIC;
  magic.copy(header, 0);
  header.writeBigUInt64BE(BigInt(totalLength), 8);
  header.writeBigUInt64BE(BigInt(firstChunkOffset), 16);

  return Buffer.concat([header, chunkBytes]);
}
