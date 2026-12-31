import { createHash } from 'crypto';
import path from 'path';
import {
  canJoinAsPages,
  findImportBlockReason,
  findStandaloneFiles,
  importFileStem,
  isIgnoredImportPath
} from './importFileRules';
import { pageRangesOf, type PageRange } from './pageRanges';
import { parseImportName, type ParsedImportName, type ResolveKnownId } from './parseImportName';
import { splitSameIdFiles } from './splitSameIdFiles';

/** 走査で見つけたファイル。relPath は移行元からの相対（`/` 区切り。文字は元のまま） */
export interface ImportFile {
  relPath: string;
  size: number;
  mtimeMs: number;
}

/**
 * 1 作品とみなす単位。画面の「ファイルごと」は `id`（同じフォルダの同じ ID だけをまとめ、ほかは 1 つずつ）。
 * `file`（何もまとめない）は画面からは選べず、前の版で走査した件のために残している。
 */
export type ImportUnitKind = 'folder' | 'file' | 'id';

/** 1 作品として取り込む候補 */
export interface ImportUnit {
  /** 元の場所（単位がファイルならファイル、ほかはフォルダ）。移行元からの相対 */
  sourcePath: string;
  /** 同じフォルダの中で件を分ける鍵（ID かファイル名）。`folder` と `file` では '' */
  unitKey: string;
  /** ページの順 */
  files: ImportFile[];
  totalBytes: number;
  parsed: ParsedImportName;
  /** 取り込めない理由。取り込めるなら null */
  blocked: string | null;
  /** 下のフォルダにもファイルがある（別の件になっている） */
  hasNestedFiles: boolean;
  /** バリアントにするときの名前の案（ファイル名から読めたとき） */
  variantLabel: string | null;
  /** ほかの場所のファイルと、1 作品のページとしてつなげるか */
  canJoin: boolean;
  /** 入っているページの番号。番号で並んでいない・ページとしてつなげないものは null */
  pageRanges: PageRange[] | null;
  /** ファイルの構成の指紋。取り込む直前に作り直し、走査の後の変化に気付くため */
  manifestHash: string;
}

export interface GroupImportOptions {
  /** 走査したフォルダ（移行元からの相対。移行元そのものは ''） */
  rootPath?: string;
  unit: ImportUnitKind;
  contentTypeId: string;
  resolveKnownId: ResolveKnownId;
}

export interface GroupImportResult {
  units: ImportUnit[];
  /** フォルダ単位のとき、走査するフォルダの直下にあって対象にしなかったファイルの数 */
  looseFileCount: number;
  ignoredFileCount: number;
}

interface UnitSeed {
  sourcePath: string;
  unitKey: string;
  files: { file: ImportFile; page: number | null }[];
  parsed: ParsedImportName;
  variantLabel?: string | null;
}

function dirOf(relPath: string): string {
  const dir = path.posix.dirname(relPath);
  return dir === '.' ? '' : dir;
}

function groupByDir(files: readonly ImportFile[]): Map<string, ImportFile[]> {
  const dirs = new Map<string, ImportFile[]>();
  for (const file of files) {
    const dir = dirOf(file.relPath);
    const list = dirs.get(dir);
    if (list) list.push(file);
    else dirs.set(dir, [file]);
  }
  return dirs;
}

/** ファイルの下にファイルを持つフォルダ（= 子孫のどこかにファイルがあるフォルダ） */
function collectAncestors(dirs: Iterable<string>): Set<string> {
  const ancestors = new Set<string>();
  for (const dir of dirs) {
    let current = dir;
    while (current !== '') {
      current = dirOf(current);
      if (ancestors.has(current)) break;
      ancestors.add(current);
    }
  }
  return ancestors;
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true });
}

/** ID の後ろの番号の順。番号の無いもの（1 枚目）が先頭で、同じなら名前の順 */
function comparePages(a: UnitSeed['files'][number], b: UnitSeed['files'][number]): number {
  return (a.page ?? -1) - (b.page ?? -1) || naturalCompare(a.file.relPath, b.file.relPath);
}

/** ファイルの構成の指紋（場所・大きさ・更新日時）。走査と、取り込む直前の両方で作る */
export function hashManifest(files: readonly ImportFile[]): string {
  const lines = files.map((f) => `${f.relPath}\0${f.size}\0${f.mtimeMs}`).sort();
  return createHash('sha256').update(lines.join('\n')).digest('hex');
}

function seedFolder(dir: string, files: ImportFile[], resolveKnownId: ResolveKnownId): UnitSeed {
  const parsed = parseImportName(path.posix.basename(dir), resolveKnownId);
  const seed = { sourcePath: dir, unitKey: '', files: files.map((file) => ({ file, page: null })) };
  if (parsed.externalId !== null || parsed.ambiguousId) return { ...seed, parsed };
  // フォルダ名に ID が無くても、中のファイルが全部同じ ID ならその作品
  const inner = files.map((f) => parseImportName(importFileStem(f.relPath), resolveKnownId));
  const { externalId, idSource } = inner[0];
  const isShared = externalId !== null && inner.every((p) => p.externalId === externalId);
  return { ...seed, parsed: isShared ? { ...parsed, externalId, idSource } : parsed };
}

function seedFile(file: ImportFile, resolveKnownId: ResolveKnownId): UnitSeed {
  const parsed = parseImportName(importFileStem(file.relPath), resolveKnownId);
  return {
    sourcePath: file.relPath,
    unitKey: '',
    files: [{ file, page: parsed.page }],
    parsed
  };
}

/** 名前が番号だけのファイル（`001.jpg`）のページ番号 */
function pageOfPlainName(file: ImportFile): number | null {
  const m = /^(?:p|page)?[\s_-]*(\d{1,4})$/i.exec(importFileStem(file.relPath));
  return m ? Number(m[1]) : null;
}

interface SameIdFiles {
  id: string;
  own: { file: ImportFile; parsed: ParsedImportName }[];
  /** ID がフォルダ名の側にあるファイル */
  byFolder: ImportFile[];
  /** 最初に見つけたファイルの読み取り */
  parsed: ParsedImportName;
}

/** 同じ ID のうち、まとめると取り込めなくなる書庫や PDF を、1 つずつの件に分ける */
function seedsOfId(dir: string, same: SameIdFiles, contentTypeId: string): UnitSeed[] {
  const nameOf = (file: ImportFile) => path.posix.basename(file.relPath);
  const all = [
    ...same.own,
    ...same.byFolder.map((file): SameIdFiles['own'][number] => ({ file, parsed: same.parsed }))
  ];
  const standalone = findStandaloneFiles(
    all.map(({ file }) => nameOf(file)),
    contentTypeId
  );
  const isAlone = (file: ImportFile) => standalone.has(nameOf(file));
  const rest = {
    ...same,
    own: same.own.filter(({ file }) => !isAlone(file)),
    byFolder: same.byFolder.filter((file) => !isAlone(file))
  };
  const seeds = all
    .filter(({ file }) => isAlone(file))
    .map(({ file, parsed }) => ({
      sourcePath: dir,
      unitKey: nameOf(file),
      files: [{ file, page: null }],
      parsed,
      variantLabel: importFileStem(file.relPath).normalize('NFC')
    }));
  const hasRest = rest.own.length + rest.byFolder.length > 0;
  return hasRest ? [...seedsOfSameId(dir, rest), ...seeds] : seeds;
}

function seedsOfSameId(dir: string, { id, own, byFolder, parsed }: SameIdFiles): UnitSeed[] {
  const pages = byFolder.map(pageOfPlainName);
  // 番号でない名前が混ざっていれば、番号も使わず名前の順のままにする
  const isNumbered = pages.every((page) => page !== null);
  const inFolder = byFolder.map((file, i) => ({ file, page: isNumbered ? pages[i] : null }));
  if (own.length === 0) return [{ sourcePath: dir, unitKey: id, files: inFolder, parsed }];
  return splitSameIdFiles(id, own).map((set, i) => ({
    sourcePath: dir,
    unitKey: set.key === '' ? id : `${id}_${set.key}`,
    files: i === 0 ? [...set.files, ...inFolder] : set.files,
    parsed: own.find(({ file }) => file === set.files[0].file)?.parsed ?? parsed,
    variantLabel: set.label
  }));
}

function seedById(
  dir: string,
  files: ImportFile[],
  { resolveKnownId, contentTypeId }: GroupImportOptions
): UnitSeed[] {
  const folder = parseImportName(path.posix.basename(dir), resolveKnownId);
  const seeds: UnitSeed[] = [];
  const byId = new Map<string, SameIdFiles>();
  for (const file of files) {
    const own = parseImportName(importFileStem(file.relPath), resolveKnownId);
    // `98765432/001.jpg` のように、ID がフォルダ名の側にある保存のしかた
    const usesFolderId = own.externalId === null && !own.ambiguousId && folder.externalId !== null;
    const parsed = usesFolderId ? folder : own;
    const id = parsed.externalId;
    if (id === null) {
      const unitKey = path.posix.basename(file.relPath);
      seeds.push({ sourcePath: dir, unitKey, files: [{ file, page: null }], parsed });
      continue;
    }
    const same = byId.get(id) ?? { id, own: [], byFolder: [], parsed };
    byId.set(id, same);
    if (usesFolderId) same.byFolder.push(file);
    else same.own.push({ file, parsed: own });
  }
  return [...seeds, ...[...byId.values()].flatMap((same) => seedsOfId(dir, same, contentTypeId))];
}

/**
 * 走査で見つけたファイルを、1 作品ずつの候補にまとめる。
 *
 * フォルダ単位で下の階層にもファイルがあるときは、**まとめずに別々の件**にして親に印を付ける
 * （まとめると、サークルのフォルダに紛れた 1 枚のせいで、下の全作品が 1 件に化ける）。
 */
export function groupImportUnits(
  files: readonly ImportFile[],
  options: GroupImportOptions
): GroupImportResult {
  const { rootPath = '', unit, contentTypeId, resolveKnownId } = options;
  const targets = files.filter((f) => !isIgnoredImportPath(f.relPath));
  const dirs = groupByDir(targets);
  const ancestors = unit === 'folder' ? collectAncestors(dirs.keys()) : new Set<string>();

  const seeds: UnitSeed[] = [];
  let looseFileCount = 0;
  for (const [dir, dirFiles] of dirs) {
    if (unit === 'file') {
      seeds.push(...dirFiles.map((file) => seedFile(file, resolveKnownId)));
    } else if (unit === 'id') {
      seeds.push(...seedById(dir, dirFiles, options));
    } else if (dir === rootPath) {
      looseFileCount = dirFiles.length;
    } else {
      seeds.push(seedFolder(dir, dirFiles, resolveKnownId));
    }
  }

  const units = seeds.map((seed): ImportUnit => {
    const sorted = seed.files.sort(comparePages).map((entry) => entry.file);
    const names = sorted.map((f) => path.posix.basename(f.relPath));
    const canJoin = canJoinAsPages(names, contentTypeId);
    return {
      sourcePath: seed.sourcePath,
      unitKey: seed.unitKey,
      files: sorted,
      totalBytes: sorted.reduce((sum, f) => sum + f.size, 0),
      parsed: seed.parsed,
      blocked: findImportBlockReason(names, contentTypeId),
      hasNestedFiles: ancestors.has(seed.sourcePath),
      variantLabel: seed.variantLabel ?? null,
      canJoin,
      pageRanges: canJoin ? pageRangesOf(seed.files.map((entry) => entry.page)) : null,
      manifestHash: hashManifest(sorted)
    };
  });
  units.sort(
    (a, b) => naturalCompare(a.sourcePath, b.sourcePath) || naturalCompare(a.unitKey, b.unitKey)
  );
  return { units, looseFileCount, ignoredFileCount: files.length - targets.length };
}
