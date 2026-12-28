// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFile } from 'fs/promises';
import {
  PUBLISHER_PROFILES_SCHEMA_PATH,
  buildPublisherProfilesJsonSchema,
  renderPublisherProfilesSchemaFile
} from '../../../../scripts/export-inbox-schema';

/**
 * パブリッシャー（サークル）のプロフィールの投函ボディの契約テスト
 * （`creatorProfilesSchema.contract.test.ts` と同じ形）。
 * 拡張は別リポジトリでコミット済みの `docs/inbox-publisher-profiles.schema.json` だけを契約として見る。
 */

const REGENERATE_HINT =
  'docs/inbox-publisher-profiles.schema.json が zod スキーマ' +
  '（server/helpers/inbox/publisherProfiles/publisherProfilesSchema.ts）と' +
  '乖離しています。`npm run inbox:schema` を実行して再生成し、生成物をコミットしてください。';

describe('publisher profile envelope JSON Schema の生成物', () => {
  it('コミット済みの生成物が今の zod スキーマと一致する', async () => {
    const committed = await readFile(PUBLISHER_PROFILES_SCHEMA_PATH, 'utf-8');
    const generated = await renderPublisherProfilesSchemaFile();
    expect(JSON.parse(committed), REGENERATE_HINT).toEqual(JSON.parse(generated));
    expect(committed, REGENERATE_HINT).toBe(generated);
  });

  it('生成物であることが description に明記されている', () => {
    expect(String(buildPublisherProfilesJsonSchema().description)).toContain(
      'npm run inbox:schema'
    );
  });
});

describe('publisher profile envelope JSON Schema の契約', () => {
  type Schema = {
    required?: string[];
    additionalProperties?: unknown;
    properties?: Record<string, unknown>;
  };
  const envelope = () => buildPublisherProfilesJsonSchema() as Schema;
  const props = () => envelope().properties as Record<string, Schema>;

  it('封筒の必須項目は platform・publisher で、未知キーを弾く', () => {
    expect([...(envelope().required ?? [])].sort()).toEqual(['platform', 'publisher']);
    expect(envelope().additionalProperties).toBe(false);
  });

  it('publisher の必須項目は externalId・name だけで、未知キーを弾く', () => {
    expect([...(props().publisher.required ?? [])].sort()).toEqual(['externalId', 'name']);
    expect(props().publisher.additionalProperties).toBe(false);
  });

  it('publisher の任意項目が揃っている（cover は無い）', () => {
    const keys = Object.keys(props().publisher.properties ?? {}).sort();
    expect(keys).toEqual(['externalId', 'icon', 'name', 'nameReading']);
  });
});
