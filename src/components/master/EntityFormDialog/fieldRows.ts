import type { FieldDef, FieldRow } from './fields';

export type FieldSegment =
  | { type: 'field'; field: FieldDef }
  | { type: 'row'; row: FieldRow; members: FieldDef[] };

/**
 * 表示中の欄を「1 欄」と「行（横並び）」の並びにまとめる。
 * - 行は最初のメンバーの位置に出し、メンバー順は `visible`（= fields）の順
 * - 表示中のメンバーが 1 つでもあれば行のまま（1 つだけでも行の包みで描く）。0 なら行ごと出さない
 * - どの行にも入らない欄は 1 欄のまま。`visible` に無い key は無視する
 * - 同じ欄が複数の行に書かれたら先に書かれた行が取る
 */
export function groupFieldRows(
  visible: ReadonlyArray<FieldDef>,
  rows: ReadonlyArray<FieldRow> = []
): FieldSegment[] {
  const owner = new Map<string, FieldRow>();
  for (const row of rows) {
    for (const key of row.keys) {
      if (!owner.has(key)) owner.set(key, row);
    }
  }
  const members = new Map<FieldRow, FieldDef[]>();
  const segments: FieldSegment[] = [];
  for (const field of visible) {
    const row = owner.get(field.key);
    if (!row) {
      segments.push({ type: 'field', field });
      continue;
    }
    const list = members.get(row);
    if (list) {
      list.push(field);
    } else {
      const created = [field];
      members.set(row, created);
      segments.push({ type: 'row', row, members: created });
    }
  }
  return segments;
}
