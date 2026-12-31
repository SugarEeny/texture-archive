// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFile } from 'fs/promises';
import {
  CREATOR_PROFILES_SCHEMA_PATH,
  buildCreatorProfilesJsonSchema,
  renderCreatorProfilesSchemaFile
} from '../../../../scripts/export-inbox-schema';

/**
 * クリエイターのプロフィールの投函ボディの契約テスト（`plansSchema.contract.test.ts` と同じ形）。
 * 拡張は別リポジトリでコミット済みの `docs/inbox-creator-profiles.schema.json` だけを契約として見る。
 */

const REGENERATE_HINT =
  'docs/inbox-creator-profiles.schema.json が zod スキーマ' +
  '（server/helpers/inbox/creatorProfiles/creatorProfilesSchema.ts）と' +
  '乖離しています。`npm run inbox:schema` を実行して再生成し、生成物をコミットしてください。';

describe('creator profile envelope JSON Schema の生成物', () => {
  it('コミット済みの生成物が今の zod スキーマと一致する', async () => {
    const committed = await readFile(CREATOR_PROFILES_SCHEMA_PATH, 'utf-8');
    const generated = await renderCreatorProfilesSchemaFile();
    expect(JSON.parse(committed), REGENERATE_HINT).toEqual(JSON.parse(generated));
    expect(committed, REGENERATE_HINT).toBe(generated);
  });

  it('生成物であることが description に明記されている', () => {
    expect(String(buildCreatorProfilesJsonSchema().description)).toContain('npm run inbox:schema');
  });
});

describe('creator profile envelope JSON Schema の契約', () => {
  type Schema = {
    required?: string[];
    additionalProperties?: unknown;
    properties?: Record<string, unknown>;
  };
  const envelope = () => buildCreatorProfilesJsonSchema() as Schema;
  const props = () => envelope().properties as Record<string, Schema>;

  it('封筒の必須項目は platform・creator で、未知キーを弾く', () => {
    expect([...(envelope().required ?? [])].sort()).toEqual(['creator', 'platform']);
    expect(envelope().additionalProperties).toBe(false);
  });

  it('creator の必須項目は externalId・name だけで、未知キーを弾く', () => {
    expect([...(props().creator.required ?? [])].sort()).toEqual(['externalId', 'name']);
    expect(props().creator.additionalProperties).toBe(false);
  });

  it('creator の任意項目が揃っている（profileImages は無い）', () => {
    const keys = Object.keys(props().creator.properties ?? {}).sort();
    expect(keys).toEqual(
      [
        'accounts',
        'adult',
        'category',
        'cover',
        'description',
        'externalId',
        'icon',
        'links',
        'name',
        'userId'
      ].sort()
    );
  });
});
