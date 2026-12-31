import * as fs from 'fs';
import path from 'path';
import {
  groupImportUnits,
  hashManifest,
  type ImportFile,
  type ImportUnitKind
} from './groupImportUnits';
import { resolveImportPath } from './importRoot';
import type { ResolveKnownId } from './parseImportName';

export interface ImportUnitRef {
  sourcePath: string;
  unitKey: string;
  externalId: string | null;
  manifestHash: string;
}

export interface ImportUnitFiles {
  /** ページの順。見つからなければ空 */
  files: ImportFile[];
  /** 走査のときから、増減も書き換えも無い */
  unchanged: boolean;
}

/** 走査のときの、件のまとめ方 */
export interface ImportUnitGrouping {
  unit: string;
  contentTypeId: string;
}

export interface ImportUnitFinder {
  find(grouping: ImportUnitGrouping, item: ImportUnitRef): Promise<ImportUnitFiles>;
}

/** 大きさと更新日時を読む前の、名前だけの一覧 */
type NameOnly = ImportFile;

interface OpenedDir {
  names: NameOnly[];
  groups: Map<string, Map<string, NameOnly[]>>;
}

/** 1 作品のページやバリアントが分かれている場所の数より、少し多いくらい */
const MAX_OPENED_DIRS = 4;

/**
 * 走査で見つけた件のファイルを引き直す（一覧は DB に持たないため）。
 *
 * **最近読んだフォルダを覚えておく。** 1 つのフォルダに数万ファイルあると、1 件ごとに
 * 読み直すだけで全体が件数の 2 乗の時間になる。続けて引くときは sourcePath の順にすること
 * （1 作品のファイルが数か所に分かれていて、行き来するのは構わない）。
 */
export function createImportUnitFiles({
  rootRealPath,
  resolveKnownId
}: {
  rootRealPath: string;
  resolveKnownId: ResolveKnownId;
}): ImportUnitFinder {
  const opened = new Map<string, OpenedDir>();

  const openDir = async (dir: string): Promise<OpenedDir> => {
    const known = opened.get(dir);
    if (known) {
      // 使ったものを後ろへ回し、いちばん使っていないものから忘れる
      opened.delete(dir);
      opened.set(dir, known);
      return known;
    }
    const absolute = await resolveImportPath(rootRealPath, dir).catch(() => null);
    const entries =
      absolute === null ? [] : await fs.promises.readdir(absolute, { withFileTypes: true });
    const names = entries
      .filter((entry) => entry.isFile())
      .map((entry) => ({ relPath: path.posix.join(dir, entry.name), size: 0, mtimeMs: 0 }));
    const found: OpenedDir = { names, groups: new Map() };
    opened.set(dir, found);
    const [oldest] = opened.keys();
    if (opened.size > MAX_OPENED_DIRS) opened.delete(oldest);
    return found;
  };

  const groupNames = (
    { names }: OpenedDir,
    { unit, contentTypeId }: ImportUnitGrouping,
    resolver: ResolveKnownId
  ): Map<string, NameOnly[]> => {
    const { units } = groupImportUnits(names, {
      unit: unit as ImportUnitKind,
      contentTypeId,
      resolveKnownId: resolver
    });
    return new Map(units.map((found) => [found.unitKey, found.files]));
  };

  const cachedGroups = (
    dir: OpenedDir,
    grouping: ImportUnitGrouping,
    resolverKey: 'known' | 'none',
    resolver: ResolveKnownId
  ) => {
    // 同じフォルダを、別の作品形式の走査からも引く
    const key = `${resolverKey}:${grouping.contentTypeId}`;
    const groups = dir.groups.get(key) ?? groupNames(dir, grouping, resolver);
    dir.groups.set(key, groups);
    return groups;
  };

  const withStats = async (names: readonly NameOnly[]): Promise<ImportFile[] | null> => {
    const files: ImportFile[] = [];
    for (const { relPath } of names) {
      const stat = await fs.promises.lstat(path.join(rootRealPath, relPath)).catch(() => null);
      if (!stat?.isFile()) return null;
      files.push({ relPath, size: stat.size, mtimeMs: Math.trunc(stat.mtimeMs) });
    }
    return files;
  };

  /** ファイルの組み合わせの候補。大きなフォルダでは組み直しが重いので、要るまで作らない */
  async function* candidatesOf(
    grouping: ImportUnitGrouping,
    item: ImportUnitRef
  ): AsyncGenerator<readonly NameOnly[]> {
    if (grouping.unit === 'file') {
      yield [{ relPath: item.sourcePath, size: 0, mtimeMs: 0 }];
      return;
    }
    const dir = await openDir(item.sourcePath);
    if (grouping.unit === 'folder') {
      yield groupNames(dir, grouping, resolveKnownId).get('') ?? [];
      return;
    }
    yield cachedGroups(dir, grouping, 'known', resolveKnownId).get(item.unitKey) ?? [];
    // 採録が増減すると、記号を挟む ID のまとまり方が変わる。走査のときの形を順に試す
    yield cachedGroups(dir, grouping, 'none', () => null).get(item.unitKey) ?? [];
    const { externalId } = item;
    if (externalId === null) return;
    const own: ResolveKnownId = (token) =>
      token.toLowerCase() === externalId.toLowerCase() ? externalId : null;
    yield groupNames(dir, grouping, own).get(item.unitKey) ?? [];
  }

  return {
    async find(grouping, item) {
      let changed: ImportFile[] = [];
      for await (const names of candidatesOf(grouping, item)) {
        const files = names.length === 0 ? null : await withStats(names);
        if (files === null) continue;
        if (hashManifest(files) === item.manifestHash) return { files, unchanged: true };
        if (changed.length === 0) changed = files;
      }
      return { files: changed, unchanged: false };
    }
  };
}
