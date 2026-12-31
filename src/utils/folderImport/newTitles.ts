import type { FolderImportItemDto } from '../../types/folderImport';

type TitledItem = Pick<
  FolderImportItemDto,
  'id' | 'name' | 'newTitle' | 'parsedTitle' | 'externalId'
>;

/** 直さなかったときに付く題名（サーバーと同じ順で決まる） */
export function defaultNewTitle({ newTitle, parsedTitle, externalId, name }: TitledItem): string {
  return newTitle ?? parsedTitle ?? externalId ?? name;
}

/**
 * 直した題名を覚える。元に戻したものは「直していない」に戻す
 * （仮の題名のままなら、後から届いた採録の題名に置き換わる）。
 */
export function withEditedTitle(
  edited: ReadonlyMap<number, string>,
  item: TitledItem,
  title: string
): Map<number, string> {
  const next = new Map(edited);
  if (title === defaultNewTitle(item)) next.delete(item.id);
  else next.set(item.id, title);
  return next;
}

/** API に送る形。空にしたものは送らない（元の題名のまま） */
export function editedTitleRows(
  edited: ReadonlyMap<number, string>
): { id: number; title: string }[] {
  return [...edited]
    .map(([id, title]) => ({ id, title: title.trim() }))
    .filter(({ title }) => title !== '');
}
