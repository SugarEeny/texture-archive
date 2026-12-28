// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFile } from 'fs/promises';
import {
  PAYMENTS_SCHEMA_PATH,
  buildPaymentsJsonSchema,
  renderPaymentsSchemaFile
} from '../../../../scripts/export-inbox-schema';

/**
 * 決済の投函ボディの契約テスト（採録の `collectedSchema.contract.test.ts` と同じ形）。
 * 拡張は別リポジトリでコミット済みの `docs/inbox-payments.schema.json` だけを契約として見る。
 */

const REGENERATE_HINT =
  'docs/inbox-payments.schema.json が zod スキーマ（server/helpers/inbox/payments/paymentsSchema.ts）と' +
  '乖離しています。`npm run inbox:schema` を実行して再生成し、生成物をコミットしてください。';

describe('payments envelope JSON Schema の生成物', () => {
  it('コミット済みの生成物が今の zod スキーマと一致する', async () => {
    const committed = await readFile(PAYMENTS_SCHEMA_PATH, 'utf-8');
    const generated = await renderPaymentsSchemaFile();
    expect(JSON.parse(committed), REGENERATE_HINT).toEqual(JSON.parse(generated));
    expect(committed, REGENERATE_HINT).toBe(generated);
  });

  it('生成物であることが description に明記されている', () => {
    expect(String(buildPaymentsJsonSchema().description)).toContain('npm run inbox:schema');
  });
});

describe('payments envelope JSON Schema の契約', () => {
  type PaymentSchema = {
    required?: string[];
    additionalProperties?: unknown;
    properties?: Record<string, unknown>;
  };
  const envelope = () => buildPaymentsJsonSchema() as PaymentSchema;
  const item = () =>
    (envelope().properties as Record<string, { items: PaymentSchema; maxItems?: number }>).payments;

  it('封筒の必須項目は platform と payments で、未知キーを弾く', () => {
    expect([...(envelope().required ?? [])].sort()).toEqual(['payments', 'platform']);
    expect(envelope().additionalProperties).toBe(false);
  });

  it('payments は 1,000 件まで（空は許す）', () => {
    expect(item().maxItems).toBe(1000);
  });

  it('決済 1 件の必須項目と strict', () => {
    expect([...(item().items.required ?? [])].sort()).toEqual([
      'amount',
      'currency',
      'paidAt',
      'payee',
      'paymentId'
    ]);
    expect(item().items.additionalProperties).toBe(false);
    expect(item().items.required ?? []).not.toContain('extra');
  });
});
