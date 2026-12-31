import type { Prisma } from '../prismaClient';

const IMPORTED = { state: 'done', contentId: { not: null } } as const;

/**
 * 元のファイルを消してよいかを確かめる件（本体・バリアント・同じ中身として取り込まなかった件）。
 * 続きのページは本体と一緒に扱うので、ここには入らない。人が外した件と、飛ばした件も入らない。
 */
export const DELETABLE_WHERE = {
  sourceDeletedAt: null,
  OR: [
    { ...IMPORTED, OR: [{ role: null }, { role: 'variant' }] },
    { role: 'same', lead: IMPORTED }
  ]
} satisfies Prisma.FolderImportItemWhereInput;
