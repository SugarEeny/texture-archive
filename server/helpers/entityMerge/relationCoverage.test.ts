// @vitest-environment node
/**
 * `prisma/schema.prisma` を機械的に解析し、Creator/Publisher/Series へ FK
 * （`@relation(fields: [...], references: [id], ...)`）を持つモデルを列挙して、
 * 各 kind 記述子（`kinds/{creator,publisher,series}.ts`）が自己申告する
 * `handledRelations`（統合の moveRefs/moveAliases で処理済みのモデル一覧）と突き合わせる。
 *
 * 将来 Creator/Publisher/Series へ新しい FK を足したのに、統合側（applyMerge の
 * moveRefs 等）を直し忘れると、ここが赤くなって気付ける（前例: apiScopeCoverage.test.ts）。
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { creatorMergeOps } from './kinds/creator';
import { platformMergeOps } from './kinds/platform';
import { publisherMergeOps } from './kinds/publisher';
import { seriesMergeOps } from './kinds/series';
import type { EntityMergeKindOps } from './kinds';
import type { EntityMergeKind } from './types';

const schemaPath = path.resolve(__dirname, '../../../prisma/schema.prisma');
const schemaText = fs.readFileSync(schemaPath, 'utf8');

type MergeTargetType = 'Creator' | 'Publisher' | 'Series' | 'Platform';

/**
 * schema.prisma のテキストから、`targetType` への `@relation(fields: ...)` を持つ
 * モデル名を集める（多対1側だけを見る。targetType 自身のモデル本体は除く）。
 */
function findRelatedModels(text: string, targetType: MergeTargetType): string[] {
  const relationField = new RegExp(`^\\s*\\w+\\s+${targetType}\\??\\s+@relation\\(`);
  const found = new Set<string>();

  for (const match of text.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)) {
    const [, modelName, body] = match;
    if (modelName === undefined || body === undefined || modelName === targetType) continue;
    for (const line of body.split('\n')) {
      if (relationField.test(line)) {
        found.add(modelName);
        break;
      }
    }
  }
  return [...found].sort();
}

const OPS_BY_KIND: Record<EntityMergeKind, EntityMergeKindOps> = {
  creator: creatorMergeOps,
  publisher: publisherMergeOps,
  series: seriesMergeOps,
  platform: platformMergeOps
};

const TARGET_TYPE_BY_KIND: Record<EntityMergeKind, MergeTargetType> = {
  creator: 'Creator',
  publisher: 'Publisher',
  series: 'Series',
  platform: 'Platform'
};

describe('統合の参照網羅（relationCoverage）', () => {
  it('schema.prisma を解析できている（走査自体が壊れていないことの前提確認）', () => {
    // 0件になると以下の突き合わせが常に空同士で素通りしてしまう
    expect(findRelatedModels(schemaText, 'Creator').length).toBeGreaterThan(0);
    expect(findRelatedModels(schemaText, 'Publisher').length).toBeGreaterThan(0);
    expect(findRelatedModels(schemaText, 'Series').length).toBeGreaterThan(0);
    expect(findRelatedModels(schemaText, 'Platform')).toHaveLength(16);
  });

  it.each(Object.keys(OPS_BY_KIND) as EntityMergeKind[])(
    '%s: schema.prisma の FK と handledRelations が一致する',
    (kind) => {
      const actual = findRelatedModels(schemaText, TARGET_TYPE_BY_KIND[kind]);
      const declared = [...OPS_BY_KIND[kind].handledRelations].sort();
      // 落ちたら kinds/{kind}.ts の moveRefs/moveAliases と handledRelations を両方直す
      expect(declared).toEqual(actual);
    }
  );
});
