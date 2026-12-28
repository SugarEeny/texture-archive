// .clip（CLIP STUDIO PAINT）に埋め込まれた SQLite（CHNKSQLi）から、キャンバスプレビュー
// PNG と寸法を取り出す。SQLite はファイルへ書き出さずバッファのまま better-sqlite3 に
// デシリアライズさせる（`new Database(buffer)` はシリアライズ済み DB を復元する）。
import Database from 'better-sqlite3';
import { findClipSqliteChunk } from './clipChunks';
import { RenderedImageError } from '../renderedImage/renderedImageError';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface ClipPreview {
  png: Buffer;
  width: number;
  height: number;
}

interface CanvasPreviewRow {
  ImageData: unknown;
  ImageWidth: unknown;
  ImageHeight: unknown;
}

function isPngBuffer(value: unknown): value is Buffer {
  return Buffer.isBuffer(value) && value.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
}

function toFiniteNumber(value: unknown): number | null {
  const n = typeof value === 'bigint' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/**
 * 壊れたバッファは `new Database()` 時点では例外にならず、最初のクエリで
 * SqliteError（code: SQLITE_NOTADB / SQLITE_CORRUPT）として判明する。
 * 「テーブルが無い」（SQLITE_ERROR）とは区別して corrupt を返す。
 */
function isCorruptDatabaseError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: string }).code;
  return code === 'SQLITE_NOTADB' || code === 'SQLITE_CORRUPT';
}

/**
 * .clip の埋め込み SQLite から CanvasPreview（複数行あれば `_PW_ID` 最小の行）の
 * PNG と寸法を読む。テーブル無し・行無し・PNG シグネチャ不一致は no-preview、
 * SQLite として開けない場合は corrupt（いずれも `findClipSqliteChunk` からの
 * corrupt / too-large / no-preview もそのまま伝播する）。
 */
export async function readClipPreview(absPath: string): Promise<ClipPreview> {
  const sqliteBuffer = await findClipSqliteChunk(absPath);

  let db: Database.Database | undefined;
  try {
    db = new Database(sqliteBuffer, { readonly: true });
  } catch {
    throw new RenderedImageError('corrupt', '.clip の埋め込み SQLite を開けません');
  }

  try {
    const row = db
      .prepare(
        `SELECT ImageData, ImageWidth, ImageHeight FROM CanvasPreview ORDER BY _PW_ID ASC LIMIT 1`
      )
      .get() as CanvasPreviewRow | undefined;

    if (!row) {
      throw new RenderedImageError('no-preview', '.clip の CanvasPreview に行がありません');
    }

    const png = row.ImageData;
    if (!isPngBuffer(png)) {
      throw new RenderedImageError(
        'no-preview',
        '.clip の CanvasPreview の画像が PNG シグネチャで始まりません'
      );
    }

    const width = toFiniteNumber(row.ImageWidth);
    const height = toFiniteNumber(row.ImageHeight);
    if (width === null || height === null) {
      throw new RenderedImageError('no-preview', '.clip の CanvasPreview の寸法が不正です');
    }

    return { png, width, height };
  } catch (error) {
    if (error instanceof RenderedImageError) throw error;
    if (isCorruptDatabaseError(error)) {
      throw new RenderedImageError('corrupt', '.clip の埋め込み SQLite が壊れています');
    }
    // CanvasPreview テーブルが無い場合は sqlite が "no such table" で例外を投げる
    throw new RenderedImageError('no-preview', '.clip に CanvasPreview テーブルがありません');
  } finally {
    db.close();
  }
}
