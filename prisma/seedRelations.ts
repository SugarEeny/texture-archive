import type { PrismaClient } from '../server/helpers/prismaClient';
import { relationInputSchema } from '../server/helpers/contentRelations/relationSchema';
import { addRelation } from '../server/helpers/contentRelations/relationWrite';
import type { RelationRole } from '../server/helpers/contentRelations/roles';

/**
 * 開発用シードの「作品の関連付け」。書き込みは本番と同じ検証と addRelation を通す。
 * 相手は seed が作った作品を題名で引き当てる（id は作り直すたびに変わりうるため）。
 */

type SeedRelation = { from: string; role: RelationRole; note?: string } & (
  { to: string } | { externalTitle: string; externalUrl: string }
);

const RELATIONS: SeedRelation[] = [
  // 小説 ↔ 挿絵
  { from: 'Web小説「神話のかけら」第1部', role: 'illustration', to: 'SNSイラスト集' },
  // 未所持の続き
  {
    from: 'Web小説「神話のかけら」第2部',
    role: 'sequel',
    externalTitle: 'Web小説「神話のかけら」第3部',
    externalUrl: 'https://example.com/plans/myth/3',
    note: '月額プランで公開'
  },
  // 試し読み（β版） ↔ 完全版
  {
    from: 'サブスク限定アーリーアクセスゲーム β版',
    role: 'full',
    to: 'ダンジョン探索RPG：深淵の迷宮'
  },
  // 関連
  { from: '冒険者の物語 Vol.1', role: 'related', to: 'ファンタジーCG集 聖騎士の戦い' },
  // 相手が R18（制限ユーザーには出ないことの確認用）
  {
    from: '冒険者の物語 Vol.1',
    role: 'illustration',
    to: '美少女CG集 ～春の庭～',
    note: 'R18 の挿絵'
  }
];

async function findByTitle(db: PrismaClient, title: string): Promise<number> {
  const rows = await db.content.findMany({
    where: { title, parentContentId: null, deletedAt: null },
    select: { id: true }
  });
  if (rows.length !== 1) {
    throw new Error(`seedRelations: 作品「${title}」が 1 件に決まりません（${rows.length} 件）`);
  }
  return rows[0].id;
}

export async function seedRelations(db: PrismaClient): Promise<void> {
  for (const relation of RELATIONS) {
    const { role, note } = relation;
    const target =
      'to' in relation
        ? { partnerContentId: await findByTitle(db, relation.to) }
        : { externalTitle: relation.externalTitle, externalUrl: relation.externalUrl };
    await addRelation(
      db,
      await findByTitle(db, relation.from),
      relationInputSchema.parse({ role, note, ...target })
    );
  }
}
