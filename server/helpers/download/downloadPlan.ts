import { HttpError } from '../HttpError';
import { isContentVisible, type AccessScope } from '../contentScope';
import {
  buildDisplayFileName,
  buildDownloadBaseName,
  dedupeFileName,
  resolveAuthorLabel,
  type AuthorSource
} from './downloadName';
import { MAX_DOWNLOAD_FILES, type SelectionEntry } from './downloadSelection';

/**
 * 「どのファイルを zip のどこへ入れるか」を決める純粋関数。
 *
 * fs にも DB にも触らないので、認可の抜けや zip 内レイアウトの崩れを
 * DB 無しのテストで押さえられる。実際のパス解決と stat はルート側の責務。
 *
 * **認可はここで完結させる。** `/api/contents/:id` の単品ガードが効くのは root だけで、
 * 選択に含まれるバリアントは素通りしてしまうため、ここで1件ずつ判定する。
 */

export interface DownloadPlanContent extends AuthorSource {
  id: number;
  title: string;
  /** バリアントの表示名。root では null */
  label: string | null;
  /** data/ からの相対パス。未 finalize だと null */
  path: string | null;
  deletedAt: Date | null;
  maturityRatingId: string | null;
  parentContentId: number | null;
  /** originalName は採録から取り込んだときの元の名前（表示とダウンロード名だけに使う） */
  contentFiles: { fileIndex: number; fileName: string | null; originalName?: string | null }[];
}

export interface DownloadPlanFile {
  contentId: number;
  fileIndex: number;
  fileName: string;
  contentPath: string;
  zipName: string;
  /** その作品が持つ唯一のファイルか。単体 DL の命名に使う */
  isSoleFile: boolean;
}

export interface DownloadPlan {
  rootName: string;
  files: DownloadPlanFile[];
}

/** 対象が見つからない/見せられない場合は存在を漏らさないよう一律 404 に倒す */
function notFound(): HttpError {
  return new HttpError(404, 'ダウンロード対象が見つかりません');
}

function isDownloadable(c: DownloadPlanContent, scope: AccessScope): boolean {
  return c.deletedAt === null && isContentVisible(scope, c.maturityRatingId);
}

/** zip 内のディレクトリ名に使えるようラベルを均す */
function variantDirName(variant: DownloadPlanContent): string {
  return buildDownloadBaseName('', variant.label ?? '', variant.id);
}

export function buildDownloadPlan(
  root: DownloadPlanContent,
  variants: DownloadPlanContent[],
  selection: SelectionEntry[],
  scope: AccessScope
): DownloadPlan {
  if (!isDownloadable(root, scope)) throw notFound();

  const rootName = buildDownloadBaseName(resolveAuthorLabel(root), root.title, root.id);
  // 選択で参照できるのは root 自身と root の直接の子だけ
  const byId = new Map<number, DownloadPlanContent>([[root.id, root]]);
  for (const v of variants) {
    if (v.parentContentId === root.id) byId.set(v.id, v);
  }

  const files: DownloadPlanFile[] = [];
  const takenNamesByDir = new Map<string, Set<string>>();
  for (const entry of selection) {
    const target = byId.get(entry.contentId);
    if (!target || !isDownloadable(target, scope)) throw notFound();
    // 未 finalize でディスク上の置き場が無い
    if (!target.path) throw notFound();

    const dir = target.id === root.id ? rootName : `${rootName}/${variantDirName(target)}`;
    const isSoleFile = usableFiles(target).length === 1;
    for (const file of selectFiles(target, entry)) {
      // 名前は元の名前（あれば）。同じディレクトリ内で重なったら (2)・(3)… を付ける。
      // 実体を指す fileName は保存名のまま
      const taken = takenNamesByDir.get(dir) ?? new Set<string>();
      takenNamesByDir.set(dir, taken);
      const entryName = dedupeFileName(
        buildDisplayFileName(file.originalName, file.fileName) ?? file.fileName,
        taken
      );
      files.push({
        contentId: target.id,
        fileIndex: file.fileIndex,
        fileName: file.fileName,
        contentPath: target.path,
        zipName: `${dir}/${entryName}`,
        isSoleFile
      });
    }
  }

  if (files.length === 0) throw notFound();
  if (files.length > MAX_DOWNLOAD_FILES) {
    // `*` の展開後に初めて超えるケース（parseSelection では数えられない）
    throw new HttpError(
      400,
      `一度にダウンロードできるファイル数の上限（${MAX_DOWNLOAD_FILES}）を超えています`
    );
  }
  return { rootName, files };
}

/** fileName が null の行は実体を指せないので対象外 */
type UsableFile = { fileIndex: number; fileName: string; originalName?: string | null };

function usableFiles(target: DownloadPlanContent): UsableFile[] {
  return target.contentFiles.filter((f): f is UsableFile => !!f.fileName);
}

/** 選択に該当する ContentFile を fileIndex 昇順で返す */
function selectFiles(target: DownloadPlanContent, entry: SelectionEntry): UsableFile[] {
  const usable = usableFiles(target);
  if (entry.fileIndexes === 'all') {
    return [...usable].sort((a, b) => a.fileIndex - b.fileIndex);
  }
  const byIndex = new Map(usable.map((f) => [f.fileIndex, f]));
  return entry.fileIndexes.map((index) => {
    const file = byIndex.get(index);
    if (!file) throw notFound();
    return file;
  });
}

/**
 * ブラウザに落とす際のファイル名。
 *
 * 作品名を前に置くのは、複数の作品から落としたときにダウンロードフォルダで
 * 衝突・混同しないようにするため（manga の実体は全て `content.cbz`）。
 * 一方で作品内のどれかを示す情報は残す必要があるので、
 * 「その作品唯一のファイル」でない限り原本名を後ろに添える。
 */
export function buildDownloadFileName(plan: DownloadPlan): string {
  if (plan.files.length !== 1) return `${plan.rootName}.zip`;

  const file = plan.files[0];
  // zipName は `rootName/[ラベル/]原本名`。ディレクトリ部分をそのまま名前の前半に使う
  const segments = file.zipName.split('/');
  const base = segments.slice(0, -1).join(' - ');
  if (file.isSoleFile) {
    const ext = file.fileName.includes('.')
      ? file.fileName.slice(file.fileName.lastIndexOf('.'))
      : '';
    return `${base}${ext}`;
  }
  // 元の名前があればそれ（zipName の末尾）。無ければ保存名
  return `${base} - ${segments[segments.length - 1]}`;
}
