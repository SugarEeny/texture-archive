import { lookupAutoSplitTagIds } from './autoSplitTags';
import type { PrismaClient, Prisma } from './prismaClient';

export type TagInput = { id?: number | null; name?: string };

/** $transaction の中からも呼べるようにトランザクションクライアントも受ける */
type Db = PrismaClient | Prisma.TransactionClient;

/**
 * タグ入力（id または name）を **タグ ID の集合** へ解決する。
 *
 * 名前で来た場合の優先順は **別名 → タグ本体 → `キャラA(制服)` の分割 → 新規作成**。
 * 別名を先に見るのは「同じ文字列が Tag.title と TagAlias.name の両方に存在しない」
 * という不変条件の帰結で、順序が逆だと分割で消した旧名がタグ本体として再作成され、
 * 統合・分割の結果が保存のたびに巻き戻る。
 *
 * 同じ name の別名行が複数ある（＝分割: `佐藤太郎(制服)` → `佐藤太郎` + `制服`）場合は
 * その全ての tagId を返すため、1 入力が N 個の ID になり得る。
 */
export async function resolveTagIds(data: TagInput, db: Db): Promise<number[]> {
  if (data.id != null) return [data.id];
  if (!data.name) return [];

  // NFC 正規化: NFD 入力（macOS ファイル名由来等）でも NFC 保存の別名・タグにマッチさせる
  // （保存も NFC に統一する。entityResolver と同じ理由）
  const name = data.name.normalize('NFC');

  const found = await lookupTagIds(name, db);
  if (found.length > 0) return found;

  const created = await db.tag.create({ data: { title: name } });
  return [created.id];
}

/**
 * 名前をタグ ID の集合へ**引くだけ**（作らない）。優先順は `resolveTagIds` と同じ
 * **別名 → タグ本体 → 分割**で、別名が複数 tagId を持てば全部、本体なら 1 件。どちらも無ければ
 * `キャラA(制服)` を登録済みの 2 つに分けられるかを見て（`lookupAutoSplitTagIds`）、だめなら `[]`。
 *
 * 切り出してあるのは、採録の解決（`GET /inbox/collected/:id/resolved`。候補提示だけで
 * 何も書かない）が保存時と同じ優先順で引くため。別々に書くと、分割で消した旧名の扱いが
 * 保存と提示で食い違う。
 */
export async function lookupTagIds(name: string, db: Db): Promise<number[]> {
  const nfcName = name.normalize('NFC');

  const aliases = await db.tagAlias.findMany({ where: { name: nfcName }, select: { tagId: true } });
  if (aliases.length > 0) return aliases.map((a) => a.tagId);

  const existing = await db.tag.findFirst({ where: { title: nfcName } });
  if (existing) return [existing.id];

  return (await lookupAutoSplitTagIds([nfcName], db)).get(nfcName) ?? [];
}

/**
 * 複数のタグ入力をまとめて解決し、重複を除いた ID 配列を返す。
 *
 * 1 入力 → N ID になったことで別々の入力が同じタグへ落ち得るため、付与テーブルへ
 * 流し込む前にここで潰す（SQLite は createMany の skipDuplicates を持たない）。
 * 直列に解決するのは、同名タグの新規作成が並列で二重に走らないようにするため。
 */
export async function resolveUniqueTagIds(tags: TagInput[], db: Db): Promise<number[]> {
  const ids = new Set<number>();
  for (const tag of tags) {
    for (const id of await resolveTagIds(tag, db)) ids.add(id);
  }
  return [...ids];
}
