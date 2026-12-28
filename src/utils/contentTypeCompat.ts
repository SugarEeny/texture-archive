import type { MasterData } from '../services/api';

/**
 * ファイル名の拡張子集合から受け入れ可能な作品形式を算出する。
 * archiveTypeAssignments の積集合で絞り込み、as-is は全拡張子を受け入れるとみなす。
 * ファイルなしの場合は全作品形式を返す。
 *
 * 追加ページの VariantBasicFields が持っていたロジックを共通 util として抽出。
 * 編集ページの selectedVariantCompatibleContentTypes 算出にも使用する。
 */
export function computeCompatibleContentTypes(
  fileNames: string[],
  masterData: MasterData
): { id: string; name: string }[] {
  if (fileNames.length === 0) return masterData.contentTypes;

  const extensions = new Set(fileNames.map((n) => n.split('.').pop()?.toLowerCase() ?? ''));

  const contentTypeSets: Set<string>[] = [];
  for (const ext of extensions) {
    const accepting = new Set<string>();
    for (const assignment of masterData.archiveTypeAssignments) {
      if (assignment.archiveTypeId === ext || assignment.archiveTypeId === 'as-is') {
        accepting.add(assignment.contentTypeId);
      }
    }
    contentTypeSets.push(accepting);
  }

  if (contentTypeSets.length === 0) return masterData.contentTypes;

  const intersection = contentTypeSets.reduce(
    (acc, set) => new Set([...acc].filter((id) => set.has(id)))
  );

  return masterData.contentTypes.filter((ct) => intersection.has(ct.id));
}
