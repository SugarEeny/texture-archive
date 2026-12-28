// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFile } from 'fs/promises';
import {
  COLLECTED_SCHEMA_PATH,
  buildCollectedJsonSchema,
  renderCollectedSchemaFile
} from '../../../scripts/export-inbox-schema';

/**
 * 投函ボディ（封筒）の契約テスト。
 *
 * ブラウザ拡張は別リポジトリで、コミット済みの `docs/inbox-collected.schema.json` だけを
 * 契約として参照する。zod スキーマを変えて生成物を更新し忘れると、拡張は古い契約を見たまま
 * 実機で 400 を食う（型検査ではどちらも通ってしまう）。ここでその乖離を機械検出する。
 *
 * 生成処理は `scripts/export-inbox-schema.ts` から import して使う。テスト側に同じ生成を
 * 書き写すと、片方だけ直した時に「テストは通るが生成物は古い」状態になって意味を失う。
 */

/** 落ちた人が次に何をすればいいか分かるように、失敗メッセージには必ず手順を載せる */
const REGENERATE_HINT =
  'docs/inbox-collected.schema.json が zod スキーマ（server/helpers/inbox/collectedSchema.ts）と' +
  '乖離しています。`npm run inbox:schema` を実行して再生成し、生成物をコミットしてください。';

describe('collected envelope JSON Schema の生成物', () => {
  it('コミット済みの生成物が今の zod スキーマと一致する', async () => {
    const committed = await readFile(COLLECTED_SCHEMA_PATH, 'utf-8');
    const generated = await renderCollectedSchemaFile();

    // 先に構造で比較する。文字列比較だけだと差分表示が読めず「何が変わったか」が分からない
    expect(JSON.parse(committed), REGENERATE_HINT).toEqual(JSON.parse(generated));
    // 整形まで一致していないと、再生成のたびに git が汚れる（冪等でなくなる）
    expect(committed, REGENERATE_HINT).toBe(generated);
  });

  it('生成物であることが description に明記されている', () => {
    const schema = buildCollectedJsonSchema();
    expect(String(schema.description)).toContain('npm run inbox:schema');
  });
});

/**
 * 拡張側の実装が前提にしてよい点。ここが変わるのはプロトコル変更なので、
 * 黙って変えられないようテストで固定する。
 */
describe('collected envelope JSON Schema の契約', () => {
  /** 封筒の必須項目。順序は問わないので集合として比較する */
  const REQUIRED_KEYS = [
    'platform',
    'externalId',
    'url',
    'moduleVersion',
    'collectedAt',
    'payload'
  ];

  function envelopeSchema(): {
    required?: string[];
    additionalProperties?: unknown;
    properties?: Record<string, unknown>;
  } {
    return buildCollectedJsonSchema();
  }

  it('必須項目が required に入っている', () => {
    const required = [...(envelopeSchema().required ?? [])].sort();
    expect(required).toEqual([...REQUIRED_KEYS].sort());
  });

  it('未知キーを弾く（additionalProperties: false）', () => {
    expect(envelopeSchema().additionalProperties).toBe(false);
  });

  it('thumbnail は任意', () => {
    const schema = envelopeSchema();
    expect(Object.keys(schema.properties ?? {})).toContain('thumbnail');
    expect(schema.required ?? []).not.toContain('thumbnail');
  });

  it('payload.requiredFee は任意で、amount / currency を必須に持つ', () => {
    type FeeSchema = { required?: string[]; additionalProperties?: unknown };
    const payload = (
      envelopeSchema().properties as Record<
        string,
        { required?: string[]; properties?: Record<string, FeeSchema> }
      >
    ).payload;
    expect(payload.required ?? []).not.toContain('requiredFee');
    const fee = payload.properties?.requiredFee;
    expect([...(fee?.required ?? [])].sort()).toEqual(['amount', 'currency']);
    expect(fee?.additionalProperties).toBe(false);
  });

  it('files は任意。kind の取りうる値は images / text / audio / video / other', () => {
    // kind ごとの件数・バイト数上限は superRefine で検証しており JSON Schema には出ない
    // （collectedFilesSchema.ts 参照）。ここで固定するのは JSON Schema に現れる形だけ
    const schema = envelopeSchema();
    expect(Object.keys(schema.properties ?? {})).toContain('files');
    expect(schema.required ?? []).not.toContain('files');

    // オブジェクト | 配列（1〜5 件）の anyOf
    type FilesObject = { properties?: { kind?: { enum?: string[] } } };
    const filesSchema = (
      schema.properties as Record<
        string,
        { anyOf?: (FilesObject & { type?: string; maxItems?: number; items?: FilesObject })[] }
      >
    ).files;
    const [objectForm, arrayForm] = filesSchema.anyOf ?? [];
    expect(arrayForm?.type).toBe('array');
    expect(arrayForm?.maxItems).toBe(5);
    expect(arrayForm?.items?.properties?.kind?.enum).toEqual(objectForm?.properties?.kind?.enum);
    expect(objectForm?.properties?.kind?.enum).toEqual([
      'images',
      'text',
      'audio',
      'video',
      'other'
    ]);
  });
});
