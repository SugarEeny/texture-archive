/**
 * クリエイター / パブリッシャー / シリーズが共有する別名の入力検証・正規化・不変条件チェック。
 *
 * 別名は「これから入ってくる入力を引き当てるキー」なので、NFD で渡されても引けるよう
 * NFC に寄せて保存する（docs/lessons.md「Unicode 正規化（NFC/NFD）と検索の不一致」）。
 * 正規化（`normalizeAliasList`）はタグの別名（`server/routes/tags/crud.ts`）とも共有する。
 * 件数・文字数の上限（`parseAliasInput`）はクリエイター / パブリッシャー / シリーズだけに掛ける。
 *
 * 「本名と別名に同じ文字列を置かない」不変条件は種別によって扱いが違う（実装計画 D2）:
 * - Creator: `Creator.name` が単独で一意でない（同名別人がいる）ため、見るのは
 *   「自分の名前との重複」だけ。他人の本名・別名との重複は許す
 * - Publisher / Series: `Publisher.name` / `Series.title` が全体で一意なので、
 *   別名も含めて「本名 / 別名のどちらの立場でも重複する文字列を持たない」を守る
 */

import { z } from 'zod';
import { HttpError } from './HttpError';
import type { PrismaClient } from './prismaClient';

/** 別名 1 件あたりの文字数上限（実装計画 ユーザー確定事項 6） */
export const ALIAS_MAX_LENGTH = 100;
/** 1 レコードが持てる別名の件数上限（実装計画 ユーザー確定事項 6） */
export const ALIAS_MAX_COUNT = 50;

/**
 * 別名を一緒に読むときの指定。並びは `aliasNamesOf` でそろえる。
 *
 * **ここに `orderBy` を付けない。** 付けると Prisma が関連の読み出しを分割しなくなり、
 * 親の件数が変数の上限（`SQLITE_MAX_BIND_VALUES`）に縛られる。
 */
export const ALIAS_SELECT = { aliases: { select: { name: true } } } as const;

/** 読んだ別名を、名前順の配列にする */
export function aliasNamesOf(entity: { aliases: readonly { name: string }[] }): string[] {
  return entity.aliases.map((a) => a.name).sort();
}

const aliasItemSchema = z
  .string({ message: '別名は文字列で指定してください' })
  .trim()
  .max(ALIAS_MAX_LENGTH, { message: `別名は${ALIAS_MAX_LENGTH}文字以内で指定してください` })
  .transform((s) => s.normalize('NFC'));

const aliasListSchema = z
  .array(aliasItemSchema, { message: 'aliases は配列で指定してください' })
  .max(ALIAS_MAX_COUNT, { message: `別名は${ALIAS_MAX_COUNT}件以内で指定してください` });

/**
 * 別名の配列を保存できる形へ揃える（上限は掛けない）。
 * trim + NFC 済みにし、空文字（trim 後に空になるものを含む）は捨て、重複は最初の
 * 出現を残して畳む（並びは入力順を保つ）。タグの別名もこれを通す。
 * @throws HttpError(400) 文字列の配列でない場合
 */
export function normalizeAliasList(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.some((item) => typeof item !== 'string')) {
    throw new HttpError(400, 'aliases は文字列の配列です');
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of raw as string[]) {
    const name = item.trim().normalize('NFC');
    if (name === '' || seen.has(name)) continue;
    seen.add(name);
    result.push(name);
  }
  return result;
}

/**
 * リクエスト body の `aliases` を検証して保存できる形へ揃える（クリエイター / パブリッシャー / シリーズ）。
 * 件数・文字数の上限を検証してから `normalizeAliasList` と同じ形に揃える。
 * @throws HttpError(400) 文字列の配列でない / 100 文字を超える要素がある / 50 件を超える場合
 */
export function parseAliasInput(raw: unknown): string[] {
  const parsed = aliasListSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? 'aliases の形式が不正です');
  }
  return normalizeAliasList(parsed.data);
}

/**
 * 別名に自分の名前と同じ文字列を含めることを禁止する（3 種共通）。
 * name / aliases はどちらも NFC 済みのものを渡すこと（呼び出し側の責務。別名側は
 * `parseAliasInput` を通せば NFC 済みになる）。Publisher / Series は「置き換え後の
 * 別名リスト」で判定することで、改名しつつ旧名を別名へ落とす更新を 1 リクエストで
 * 通す（実装計画 D5）。
 * @throws HttpError(409) 別名に自分の名前と同じ文字列が含まれる場合
 */
export function assertAliasesExcludeOwnName(name: string, aliases: string[]): void {
  if (aliases.includes(name)) {
    throw new HttpError(409, '名前と同じ別名は登録できません');
  }
}

/**
 * Publisher: 名前を書く（作成・改名）ときに、その名前が既に別名として登録されて
 * いないかを確認する。`Publisher.name` は全体で一意なので、別名を含めて重複を防ぐ。
 * selfId を渡すと自分自身の別名は比較対象から除く（「別名だったものを名前へ昇格
 * させる」更新を1リクエストで通すため。実装計画 D5）
 * @throws HttpError(409) 別名として既に登録されている場合
 */
export async function assertPublisherNameNotAliased(
  db: PrismaClient,
  name: string,
  selfId?: number
): Promise<void> {
  const alias = await db.publisherAlias.findFirst({
    where: { name, ...(selfId !== undefined && { publisherId: { not: selfId } }) },
    select: { name: true }
  });
  if (alias) {
    throw new HttpError(409, 'その名前は別名として登録されています');
  }
}

/**
 * Platform 版。`assertPublisherNameNotAliased` と同じ規則（`Platform.name` が対象）に加え、
 * 他の行の sourceName（拡張から受けた名前）と同じ名前も 409 にする。名前解決は
 * name → sourceName → 別名の順なので、そうするとその名前の投函が黙ってこちらへ移るため。
 * 自分の sourceName と同じ名前（仮登録の名前を受けた名前に戻す）は通す
 */
export async function assertPlatformNameNotAliased(
  db: PrismaClient,
  name: string,
  selfId?: number
): Promise<void> {
  const notSelf = selfId !== undefined ? { not: selfId } : undefined;
  const [alias, source] = await Promise.all([
    db.platformAlias.findFirst({
      where: { name, ...(notSelf && { platformId: notSelf }) },
      select: { name: true }
    }),
    db.platform.findFirst({
      where: { sourceName: name, ...(notSelf && { id: notSelf }) },
      select: { id: true }
    })
  ]);
  if (alias) {
    throw new HttpError(409, 'その名前は別名として登録されています');
  }
  if (source) {
    throw new HttpError(409, 'その名前は拡張から受けた名前として使われています');
  }
}

/** Series 版。`assertPublisherNameNotAliased` と同じ規則（`Series.title` が対象） */
export async function assertSeriesNameNotAliased(
  db: PrismaClient,
  title: string,
  selfId?: number
): Promise<void> {
  const alias = await db.seriesAlias.findFirst({
    where: { name: title, ...(selfId !== undefined && { seriesId: { not: selfId } }) },
    select: { name: true }
  });
  if (alias) {
    throw new HttpError(409, 'その名前は別名として登録されています');
  }
}

/**
 * Publisher: 別名を書くときに、いずれかの本名または他レコードの別名として既に
 * 使われていないかを確認する（別名の全体一意は PK でも守られるが、P2002 ではなく
 * 分かる文言の 409 にするためアプリ側でも確認する）。
 * selfId を渡すと自分自身の本名・別名は比較対象から除く（改名しつつ旧名を別名へ
 * 落とす更新を1リクエストで通すため。実装計画 D5）
 * @throws HttpError(409) 本名または他レコードの別名として既に使われている場合
 */
export async function assertPublisherAliasesAvailable(
  db: PrismaClient,
  aliases: string[],
  selfId?: number
): Promise<void> {
  if (aliases.length === 0) return;
  const [nameConflict, aliasConflict] = await Promise.all([
    db.publisher.findFirst({
      where: { name: { in: aliases }, ...(selfId !== undefined && { id: { not: selfId } }) },
      select: { name: true }
    }),
    db.publisherAlias.findFirst({
      where: {
        name: { in: aliases },
        ...(selfId !== undefined && { publisherId: { not: selfId } })
      },
      select: { name: true }
    })
  ]);
  if (nameConflict) {
    throw new HttpError(409, `その名前は既に使われています: ${nameConflict.name}`);
  }
  if (aliasConflict) {
    throw new HttpError(409, `その別名は既に使われています: ${aliasConflict.name}`);
  }
}

/** Series 版。`assertPublisherAliasesAvailable` と同じ規則（`Series.title` が対象） */
export async function assertSeriesAliasesAvailable(
  db: PrismaClient,
  aliases: string[],
  selfId?: number
): Promise<void> {
  if (aliases.length === 0) return;
  const [nameConflict, aliasConflict] = await Promise.all([
    db.series.findFirst({
      where: { title: { in: aliases }, ...(selfId !== undefined && { id: { not: selfId } }) },
      select: { title: true }
    }),
    db.seriesAlias.findFirst({
      where: { name: { in: aliases }, ...(selfId !== undefined && { seriesId: { not: selfId } }) },
      select: { name: true }
    })
  ]);
  if (nameConflict) {
    throw new HttpError(409, `その名前は既に使われています: ${nameConflict.title}`);
  }
  if (aliasConflict) {
    throw new HttpError(409, `その別名は既に使われています: ${aliasConflict.name}`);
  }
}

/**
 * Platform: 別名を書くときに、他の行の name / 別名 / sourceName と重ならないかを確認する。
 * sourceName を見るのはプラットフォーム特有: findPlatformByName は name → sourceName → 別名の順に
 * 引くので、他の行の sourceName と同じ別名は永遠に当たらない。
 * @throws HttpError(409) 他の行の本名・sourceName・別名として既に使われている場合
 */
export async function assertPlatformAliasesAvailable(
  db: PrismaClient,
  aliases: string[],
  selfId?: number
): Promise<void> {
  if (aliases.length === 0) return;
  const notSelf = selfId !== undefined ? { id: { not: selfId } } : {};
  const [nameConflict, sourceConflict, aliasConflict] = await Promise.all([
    db.platform.findFirst({
      where: { name: { in: aliases }, ...notSelf },
      select: { name: true }
    }),
    db.platform.findFirst({
      where: { sourceName: { in: aliases }, ...notSelf },
      select: { sourceName: true }
    }),
    db.platformAlias.findFirst({
      where: {
        name: { in: aliases },
        ...(selfId !== undefined && { platformId: { not: selfId } })
      },
      select: { name: true }
    })
  ]);
  if (nameConflict) {
    throw new HttpError(409, `その名前は既に使われています: ${nameConflict.name}`);
  }
  if (sourceConflict) {
    throw new HttpError(409, `その名前は既に使われています: ${sourceConflict.sourceName}`);
  }
  if (aliasConflict) {
    throw new HttpError(409, `その別名は既に使われています: ${aliasConflict.name}`);
  }
}

/**
 * Platform の `aliases` 入力を検証して保存できる形へ揃える（POST / PUT 共通）。
 * 自分の sourceName と同じ別名は既に自分に当たるので黙って落とす
 * （確認済みの行では画面に sourceName が出ず、409 だと理由が分からない）。
 * @param ownName 置き換え後の自分の名前（NFC 済み）
 * @param self 更新対象の行（PUT）。POST は省略
 */
export async function parsePlatformAliases(
  db: PrismaClient,
  raw: unknown,
  ownName: string,
  self?: { id: number; sourceName: string | null }
): Promise<string[]> {
  const aliases = parseAliasInput(raw).filter((a) => a !== self?.sourceName);
  assertAliasesExcludeOwnName(ownName, aliases);
  await assertPlatformAliasesAvailable(db, aliases, self?.id);
  return aliases;
}
