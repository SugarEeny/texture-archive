// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFile } from 'fs/promises';
import {
  OWNED_ELSEWHERE_SCHEMA_PATH,
  buildOwnedElsewhereJsonSchema,
  renderOwnedElsewhereSchemaFile
} from '../../../../scripts/export-inbox-schema';

/** 照会ボディの契約テスト。拡張は docs/inbox-owned-elsewhere.schema.json だけを契約として参照する */
const REGENERATE_HINT =
  'docs/inbox-owned-elsewhere.schema.json が zod スキーマ' +
  '（server/helpers/inbox/ownedElsewhere/ownedElsewhereSchema.ts）と乖離しています。' +
  '`npm run inbox:schema` を実行して再生成し、生成物をコミットしてください。';

describe('owned-elsewhere query JSON Schema の生成物', () => {
  it('コミット済みの生成物が今の zod スキーマと一致する', async () => {
    const committed = await readFile(OWNED_ELSEWHERE_SCHEMA_PATH, 'utf-8');
    const generated = await renderOwnedElsewhereSchemaFile();
    expect(JSON.parse(committed), REGENERATE_HINT).toEqual(JSON.parse(generated));
    expect(committed, REGENERATE_HINT).toBe(generated);
  });

  it('生成物であることが description に明記されている', () => {
    expect(String(buildOwnedElsewhereJsonSchema().description)).toContain('npm run inbox:schema');
  });

  it('works が必須で 1〜50 件、未知キーを弾く', () => {
    const schema = buildOwnedElsewhereJsonSchema() as {
      required?: string[];
      additionalProperties?: unknown;
      properties?: { works?: { minItems?: number; maxItems?: number } };
    };
    expect(schema.required).toEqual(['works']);
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties?.works?.minItems).toBe(1);
    expect(schema.properties?.works?.maxItems).toBe(50);
  });
});
