import type { RebuildLayout } from './slotRebuild';

type AnchoredRecord = {
  id: number;
  filePath: string | null;
  fileName: string | null;
};

type ProgressRecord = AnchoredRecord & { position: number; fileIndex: number };
type ImageMetaRecord = AnchoredRecord & { fileIndex: number; entryIndex: number | null };

// ── 内部ユーティリティ ─────────────────────────────────────────────────────

/**
 * layout の kept エントリを事前に Map 化した matcher を生成する（O(metas×layout) 解消）。
 * 突合セマンティクスは従来の線形探索と等価:
 * - archive モード（fileName 非 null）: oldFileName + oldFilePath の複合キーで突合
 *   （filePath=null は oldFilePath が非 null string のため常に不一致 → undefined）
 * - files モード（fileName null）: oldFilePath で突合
 * - 同一キーの kept エントリが複数ある場合は先頭が勝つ（find と同じ）
 */
export function createLayoutMatcher(layout: RebuildLayout) {
  type LayoutEntry = RebuildLayout[0];
  const archiveMap = new Map<string, LayoutEntry>();
  const filesMap = new Map<string, LayoutEntry>();

  for (const p of layout) {
    if (!p.source || p.source.kind !== 'kept') continue;
    const src = p.source;
    if (src.oldFileName !== null) {
      const key = `${src.oldFileName}\x00${src.oldFilePath}`;
      if (!archiveMap.has(key)) archiveMap.set(key, p);
    }
    if (!filesMap.has(src.oldFilePath)) filesMap.set(src.oldFilePath, p);
  }

  return {
    find(filePath: string | null, fileName: string | null): LayoutEntry | undefined {
      if (filePath === null && fileName === null) return undefined;
      if (fileName !== null) {
        // archive モード: filePath=null は突合不能（oldFilePath は常に string）
        if (filePath === null) return undefined;
        return archiveMap.get(`${fileName}\x00${filePath}`);
      }
      // files モード
      return filePath === null ? undefined : filesMap.get(filePath);
    }
  };
}

// ── progress ───────────────────────────────────────────────────────────────

export type ProgressRemapResult = {
  updates: {
    id: number;
    position: number;
    fileIndex: number;
    filePath: string | null;
    fileName: string | null;
  }[];
  deletes: number[];
};

/**
 * RebuildLayout を使って progress を再マップする。
 * 未マッチ（削除ページ）は削除。
 */
export function remapProgressByLayout(
  progresses: ProgressRecord[],
  layout: RebuildLayout
): ProgressRemapResult {
  const updates: ProgressRemapResult['updates'] = [];
  const deletes: number[] = [];
  const matcher = createLayoutMatcher(layout);

  for (const prog of progresses) {
    const entry = matcher.find(prog.filePath, prog.fileName);
    if (!entry) {
      deletes.push(prog.id);
      continue;
    }
    const changed =
      entry.pageNumber !== prog.position ||
      entry.fileIndex !== prog.fileIndex ||
      entry.newFilePath !== prog.filePath ||
      entry.newFileName !== prog.fileName;
    if (changed) {
      updates.push({
        id: prog.id,
        position: entry.pageNumber,
        fileIndex: entry.fileIndex,
        filePath: entry.newFilePath,
        fileName: entry.newFileName
      });
    }
  }

  return { updates, deletes };
}

// ── videoMoments ───────────────────────────────────────────────────────────

export type VideoMomentRecord = {
  id: number;
  fileIndex: number;
  filePath: string | null;
  fileName: string | null;
};

export type VideoMomentRemapResult = {
  updates: VideoMomentRecord[];
  deletes: number[];
};

/**
 * 動画/音声コンテンツのモーメント（ブックマーク・注釈・進捗）を再マップする（files モード専用）。
 * - 突合キー: filePath (= ContentFile.fileName)
 * - kept ファイル: 新 fileIndex に更新（ms は保持）
 * - 未マッチ / filePath=null: 削除
 */
export function remapVideoMomentsByLayout(
  records: VideoMomentRecord[],
  layout: RebuildLayout
): VideoMomentRemapResult {
  const updates: VideoMomentRecord[] = [];
  const deletes: number[] = [];
  const matcher = createLayoutMatcher(layout);

  for (const rec of records) {
    const entry = matcher.find(rec.filePath, null);
    if (!entry) {
      deletes.push(rec.id);
      continue;
    }
    if (entry.fileIndex !== rec.fileIndex) {
      updates.push({
        id: rec.id,
        fileIndex: entry.fileIndex,
        filePath: entry.newFilePath,
        fileName: null
      });
    }
  }

  return { updates, deletes };
}

// ── imageMeta ──────────────────────────────────────────────────────────────

export type ImageMetaCarry = {
  id: number;
  fileIndex: number;
  entryIndex: number | null;
  filePath: string | null;
  fileName: string | null;
};

export type ImageMetaRemapResult = {
  carries: ImageMetaCarry[]; // 既存 pHash を引き継ぐ行 (kept ページのみ)
  deletes: number[]; // 削除 or 旧来アンカーなし → 行を削除
};

/**
 * RebuildLayout を使って ImageMeta を再マップする。
 * - kept ページ: fileIndex/entryIndex/アンカーを新値に更新（pHash は引き継ぎ）
 * - 未マッチ/旧来アンカーなし: 削除（new ページの ImageMeta は finalize で再計算）
 */
export function remapImageMetaByLayout(
  metas: ImageMetaRecord[],
  layout: RebuildLayout
): ImageMetaRemapResult {
  const carries: ImageMetaCarry[] = [];
  const deletes: number[] = [];
  const matcher = createLayoutMatcher(layout);

  for (const meta of metas) {
    const entry = matcher.find(meta.filePath, meta.fileName);
    if (!entry) {
      deletes.push(meta.id);
      continue;
    }
    carries.push({
      id: meta.id,
      fileIndex: entry.fileIndex,
      entryIndex: entry.entryIndex,
      filePath: entry.newFilePath,
      fileName: entry.newFileName
    });
  }

  return { carries, deletes };
}

// ── carry の重複ターゲット collapse ──────────────────────────────────────────

type CollapsibleCarry = {
  id: number;
  fileIndex: number;
  entryIndex: number | null;
};

export type CollapseDuplicateTargetsResult<C extends CollapsibleCarry> = {
  carries: C[];
  deletes: number[];
};

/**
 * 同一ターゲット (fileIndex, entryIndex) へ複数の carry が集まった時に先頭だけを残し、
 * 残りを削除側へ回す（2倍化した cbz の破損行を自己修復する）。
 * imageMeta / contentAnnotation / pageAttribute の remap（applyMetaRemap.ts）で共通に使う。
 * 元々 deletes に入っている行（未マッチ・アンカー無し）はそのまま素通しする。
 */
export function collapseDuplicateTargets<C extends CollapsibleCarry>(
  rawCarries: readonly C[],
  rawDeletes: readonly number[]
): CollapseDuplicateTargetsResult<C> {
  const targetSeen = new Set<string>();
  const carries: C[] = [];
  const deletes: number[] = [...rawDeletes];
  for (const c of rawCarries) {
    const key = `${c.fileIndex}:${c.entryIndex}`;
    if (targetSeen.has(key)) {
      deletes.push(c.id);
    } else {
      targetSeen.add(key);
      carries.push(c);
    }
  }
  return { carries, deletes };
}
