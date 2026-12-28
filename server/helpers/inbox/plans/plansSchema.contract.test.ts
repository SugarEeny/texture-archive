// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFile } from 'fs/promises';
import {
  PLANS_SCHEMA_PATH,
  buildPlansJsonSchema,
  renderPlansSchemaFile
} from '../../../../scripts/export-inbox-schema';

/**
 * プラン一覧の投函ボディの契約テスト（`paymentsSchema.contract.test.ts` と同じ形）。
 * 拡張は別リポジトリでコミット済みの `docs/inbox-plans.schema.json` だけを契約として見る。
 */

const REGENERATE_HINT =
  'docs/inbox-plans.schema.json が zod スキーマ（server/helpers/inbox/plans/plansSchema.ts）と' +
  '乖離しています。`npm run inbox:schema` を実行して再生成し、生成物をコミットしてください。';

describe('plans envelope JSON Schema の生成物', () => {
  it('コミット済みの生成物が今の zod スキーマと一致する', async () => {
    const committed = await readFile(PLANS_SCHEMA_PATH, 'utf-8');
    const generated = await renderPlansSchemaFile();
    expect(JSON.parse(committed), REGENERATE_HINT).toEqual(JSON.parse(generated));
    expect(committed, REGENERATE_HINT).toBe(generated);
  });

  it('生成物であることが description に明記されている', () => {
    expect(String(buildPlansJsonSchema().description)).toContain('npm run inbox:schema');
  });
});

describe('plans envelope JSON Schema の契約', () => {
  type Schema = {
    required?: string[];
    additionalProperties?: unknown;
    properties?: Record<string, unknown>;
  };
  const envelope = () => buildPlansJsonSchema() as Schema;
  const props = () => envelope().properties as Record<string, Schema & { items?: Schema }>;

  it('封筒の必須項目は platform・creator・plans で、未知キーを弾く', () => {
    expect([...(envelope().required ?? [])].sort()).toEqual(['creator', 'plans', 'platform']);
    expect(envelope().additionalProperties).toBe(false);
  });

  it('plans は 1〜50 件', () => {
    const plans = props().plans as { minItems?: number; maxItems?: number };
    expect(plans.minItems).toBe(1);
    expect(plans.maxItems).toBe(50);
  });

  it('creator の必須項目と strict', () => {
    expect([...(props().creator.required ?? [])].sort()).toEqual(['externalId', 'name']);
    expect(props().creator.additionalProperties).toBe(false);
  });

  it('プラン 1 件の必須項目と strict（任意項目は必須に含めない）', () => {
    const item = props().plans.items as Schema;
    expect([...(item.required ?? [])].sort()).toEqual(['currency', 'externalId', 'fee', 'name']);
    expect(item.additionalProperties).toBe(false);
  });
});
