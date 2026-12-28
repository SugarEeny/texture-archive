import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { openZipOnce } from '../../hooks/articleDrafts/useLocalMediaUrl';
import { getPdfPageCountClient } from '../../utils/pdfClient';
import {
  isArchiveFile,
  isImageFile,
  isPdfFileName,
  isReadableArchive
} from '../../utils/fileUtils';
import { pendingSnippet, type InsertSection } from '../../utils/articleDrafts/insertSources';
import { previewKindOf } from '../../utils/articleDrafts/pendingRefLookup';
import { logger } from '../../utils/logger';
import { InsertTiles, type InsertTileData } from './ArticleInsertTiles';

type Local = Extract<InsertSection, { kind: 'local' }>;

/** zip の中で挿せる画像（ディレクトリ配下の __MACOSX・ドットファイルは除く）。並びは番号に依らず見た目だけ自然順 */
function imageEntries(names: readonly string[]): string[] {
  return names
    .filter((n) => !n.startsWith('__MACOSX/') && !n.split('/').pop()!.startsWith('.'))
    .filter(isImageFile)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

const baseName = (p: string): string => p.split('/').pop() ?? p;

/** zip の entry 一覧と PDF のページ数は非同期で読む。File ごとに 1 回だけ */
function useArchiveInfo(files: readonly File[], mode: Local['mode']) {
  const [info, setInfo] = useState<ReadonlyMap<File, string[] | number | null>>(new Map());
  useEffect(() => {
    if (mode !== 'pages') return;
    let cancelled = false;
    const put = (f: File, v: string[] | number | null) => {
      if (!cancelled) setInfo((prev) => new Map(prev).set(f, v));
    };
    for (const f of files) {
      const task = isReadableArchive(f.name)
        ? openZipOnce(f).then((z) => put(f, imageEntries(z.names)))
        : isPdfFileName(f.name)
          ? getPdfPageCountClient(f).then((n) => put(f, n))
          : null;
      task?.catch((e: unknown) => {
        // null = 読めなかった。タイルは出さず、その旨を区画に出す
        put(f, null);
        logger.warn('ArticleInsertLocalGrid', 'ファイルの中身を読めませんでした', {
          name: f.name,
          error: e instanceof Error ? e.message : String(e)
        });
      });
    }
    return () => {
      cancelled = true;
    };
  }, [files, mode]);
  return info;
}

function tilesFor(
  section: Local,
  info: ReadonlyMap<File, string[] | number | null>
): { tiles: InsertTileData[]; unreadable: string[]; unopenable: string[] } {
  const tiles: InsertTileData[] = [];
  const unreadable: string[] = [];
  const unopenable: string[] = [];
  const base = { slotKey: section.slotKey };
  for (const file of section.files) {
    const loaded = section.mode === 'pages' ? info.get(file) : undefined;
    const ref = { ...base, fileName: file.name };
    // 中身を読み終えるまでは出さない（丸ごと 1 枚の参照を誤って挿させない）
    const opensInside =
      section.mode === 'pages' && (isReadableArchive(file.name) || isPdfFileName(file.name));
    // cbr / rar / 7z などはブラウザで開けない。丸ごと 1 枚で挿しても保存後に解決できない参照になる
    if (section.mode === 'pages' && isArchiveFile(file.name) && !isReadableArchive(file.name)) {
      unopenable.push(file.name);
      continue;
    }
    if (opensInside && loaded === undefined) continue;
    // 読めなかった zip / PDF を丸ごと 1 枚で挿しても、保存後に解決できない参照になる
    if (opensInside && loaded === null) {
      unreadable.push(file.name);
      continue;
    }
    if (Array.isArray(loaded)) {
      for (const entryName of loaded) {
        const label = baseName(entryName);
        tiles.push({
          key: `${file.name}/e/${entryName}`,
          label,
          snippet: pendingSnippet({ ...ref, target: { kind: 'entry', entryName } }, label),
          thumb: { file, entryName }
        });
      }
    } else if (typeof loaded === 'number') {
      for (let page = 1; page <= loaded; page++) {
        const label = `${file.name} p.${page}`;
        // PDF のページは描画が重いのでタイルには絵を出さない（プレビュー側で描く）
        tiles.push({
          key: `${file.name}/p/${page}`,
          label,
          shortLabel: `p.${page}`,
          snippet: pendingSnippet({ ...ref, target: { kind: 'page', page } }, label)
        });
      }
    } else {
      const kind = previewKindOf(file.name);
      tiles.push({
        key: `${file.name}/f`,
        label: file.name,
        snippet: pendingSnippet({ ...ref, target: { kind: 'file' } }, file.name),
        ...(kind === 'image' ? { thumb: { file } } : { row: kind === 'other' ? 'file' : kind })
      });
    }
  }
  return { tiles, unreadable, unopenable };
}

/**
 * 手元（保存前）のファイルのタイル。画像系の作品形式では zip / cbz の中の画像と PDF のページを
 * 1 枚ずつ、ファイル系では zip も丸ごと 1 枚。zip は File ごとに 1 回だけ開く
 */
export function ArticleInsertLocalGrid({
  section,
  onPick,
  disabled
}: {
  section: Local;
  onPick: (snippet: string) => void;
  disabled?: boolean;
}): ReactNode {
  const info = useArchiveInfo(section.files, section.mode);
  const { tiles, unreadable, unopenable } = useMemo(() => tilesFor(section, info), [section, info]);
  return (
    <div className='flex flex-col gap-2'>
      {unreadable.map((name) => (
        <p key={name} className='text-xs text-muted-foreground'>
          {name} の中身を読み込めませんでした
        </p>
      ))}
      {unopenable.map((name) => (
        <p key={name} className='text-xs text-muted-foreground'>
          {name} の中身を開けないので挿入できません
        </p>
      ))}
      <InsertTiles tiles={tiles} onPick={onPick} disabled={disabled} pending />
    </div>
  );
}
