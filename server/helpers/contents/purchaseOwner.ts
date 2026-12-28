import { z } from 'zod';
import type { Prisma, PrismaClient } from '../prismaClient';
import { resolveCreator, resolvePublisher } from '../entityResolver';
import { HttpError } from '../HttpError';

/**
 * 購入の作品の持ち主。**サークル（publisher）か作者（author）のどちらか片方だけ**を持つ。
 * DB の CHECK は置かず、アプリ側で 3 段に守る:
 *   1. 入力の zod（下の 2 つのスキーマ）
 *   2. 書き手をここの `resolvePurchaseOwner` 1 つに絞り、必ず片方 null の組を返す
 *   3. 全行の XOR を確かめる不変条件テスト（server/test/purchaseOwnerInvariant.test.ts）
 * ContentPurchase の publisherId / authorId を書く経路は、必ずこの関数の戻り値を使うこと。
 */
type Db = PrismaClient | Prisma.TransactionClient;

export const ownerRefSchema = z.object({
  id: z.number().nullable().optional(),
  name: z.string().optional()
});

export type OwnerRef = z.infer<typeof ownerRefSchema>;

/** id か空でない名前があれば「指定あり」。空の欄が `{ id: null, name: '' }` で届くため */
export function hasOwnerRef(ref: OwnerRef | null | undefined): boolean {
  if (!ref) return false;
  return ref.id != null || (ref.name?.trim() ?? '') !== '';
}

const BOTH_MESSAGE =
  'purchase にはパブリッシャー（publisher）と作者（author）のどちらか一方だけを指定してください';
const NONE_MESSAGE = 'purchase にはパブリッシャー（publisher）か作者（author）のどちらかが必須です';

const ownerFields = {
  publisher: ownerRefSchema.optional(),
  author: ownerRefSchema.optional()
};

/** 更新: 片方だけ（または何も無し = 変更なし）。両方は 400 */
export const purchaseOwnerUpdateSchema = z
  .object(ownerFields)
  .refine((v) => !(hasOwnerRef(v.publisher) && hasOwnerRef(v.author)), { message: BOTH_MESSAGE });

/** 作成: ちょうど 1 つ */
export const purchaseOwnerCreateSchema = z.object(ownerFields).superRefine((v, ctx) => {
  const count = Number(hasOwnerRef(v.publisher)) + Number(hasOwnerRef(v.author));
  if (count !== 1)
    ctx.addIssue({ code: 'custom', message: count === 0 ? NONE_MESSAGE : BOTH_MESSAGE });
});

export interface PurchaseOwner {
  publisherId: number | null;
  authorId: number | null;
}

/**
 * 入力から持ち主を解決し、**必ず片方だけ null の組**を返す。
 * 両方・どちらも無しは、マスタを作る前に 400 にする（先に作ると孤児が残る）。
 */
export async function resolvePurchaseOwner(
  input: { publisher?: OwnerRef; author?: OwnerRef },
  db: Db
): Promise<PurchaseOwner> {
  const hasPublisher = hasOwnerRef(input.publisher);
  const hasAuthor = hasOwnerRef(input.author);
  if (hasPublisher && hasAuthor) throw new HttpError(400, BOTH_MESSAGE);
  if (!hasPublisher && !hasAuthor) throw new HttpError(400, NONE_MESSAGE);

  if (hasPublisher) {
    const publisherId = await resolvePublisher(input.publisher!, db);
    if (publisherId === null) throw new HttpError(400, NONE_MESSAGE);
    return { publisherId, authorId: null };
  }
  const authorId = await resolveCreator(input.author!, db);
  if (authorId === null) throw new HttpError(400, NONE_MESSAGE);
  return { publisherId: null, authorId };
}
