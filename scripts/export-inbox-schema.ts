/**
 * `/api/inbox` へ投函するボディ（封筒）の JSON Schema を、zod スキーマから生成して
 * `docs/` へ書き出すスクリプト。採録の封筒（買った事実は封筒の中の任意項目 `purchase`）と、
 * 定額支援の決済履歴の封筒（`POST /api/inbox/payments`）・プラン一覧の封筒
 * （`POST /api/inbox/plans`）・クリエイターのプロフィールの封筒（`POST /api/inbox/creator-profiles`）・パブリッシャーの
 * プロフィールの封筒（`POST /api/inbox/publisher-profiles`）、別のサイトで持っている作品の照会のボディ
 * （`POST /api/inbox/owned-elsewhere`）の 6 本。
 *
 * 背景:
 *   ブラウザ拡張は別リポジトリで開発する。封筒の形を拡張側へ「写す」と、片方だけ項目を
 *   足しても両方の型検査は通り、実機で初めて落ちる（このリポジトリでは `src/types/dashboard`
 *   で実際に起きた）。唯一の定義である zod スキーマから機械生成した JSON Schema を
 *   コミットし、拡張リポジトリはそれだけを契約として参照する。
 *
 * 実行:
 *   npm run inbox:schema
 *
 *   生成物は手で編集しない。コミット済みの生成物と zod スキーマの乖離は
 *   `server/helpers/inbox/*.contract.test.ts` が検出する
 *   （テストはこのファイルの生成処理をそのまま呼ぶので、生成規則は一箇所にしかない）。
 */
import path from 'path';
import { writeFile } from 'fs/promises';
import { format, resolveConfig } from 'prettier';
import { z, type ZodType } from 'zod';
import { collectedEnvelopeSchema } from '../server/helpers/inbox/collectedSchema';
import { paymentsEnvelopeSchema } from '../server/helpers/inbox/payments/paymentsSchema';
import { creatorProfileEnvelopeSchema } from '../server/helpers/inbox/creatorProfiles/creatorProfilesSchema';
import { publisherProfileEnvelopeSchema } from '../server/helpers/inbox/publisherProfiles/publisherProfilesSchema';
import { plansEnvelopeSchema } from '../server/helpers/inbox/plans/plansSchema';
import { ownedElsewhereQuerySchema } from '../server/helpers/inbox/ownedElsewhere/ownedElsewhereSchema';
import { logger } from '../server/helpers/logger';

/** 生成物の出力先。テストからも参照して、パスの二重管理を避ける */
export const COLLECTED_SCHEMA_PATH = path.resolve(__dirname, '../docs/inbox-collected.schema.json');

export const PAYMENTS_SCHEMA_PATH = path.resolve(__dirname, '../docs/inbox-payments.schema.json');

export const PLANS_SCHEMA_PATH = path.resolve(__dirname, '../docs/inbox-plans.schema.json');

export const CREATOR_PROFILES_SCHEMA_PATH = path.resolve(
  __dirname,
  '../docs/inbox-creator-profiles.schema.json'
);

export const PUBLISHER_PROFILES_SCHEMA_PATH = path.resolve(
  __dirname,
  '../docs/inbox-publisher-profiles.schema.json'
);

export const OWNED_ELSEWHERE_SCHEMA_PATH = path.resolve(
  __dirname,
  '../docs/inbox-owned-elsewhere.schema.json'
);

/**
 * 拡張の開発者がこのファイルを最初に開く前提で、日本語で「生成物である」ことを明記する。
 * 生成元と、既定値を持つ項目の扱いは封筒ごとに違うので引数で受ける。
 */
function describeSchema(source: string, extra: readonly string[]): string {
  return [
    'これは生成物です。直接編集せず `npm run inbox:schema` で再生成してください。',
    `生成元: ${source}。`,
    'ブラウザ拡張が POST する封筒の形（＝送る側が満たすべき形）を表します。',
    ...extra
  ].join('\n');
}

/**
 * zod スキーマから JSON Schema ドキュメントを組み立てる。
 *
 * `io: 'input'` が要点。封筒には `.default()` や `.transform()` が付いた項目があるため、
 * 既定（出力側）で出すと「サーバが解釈し終えた後の形」になり、拡張が送るべき形と食い違う。
 * 例えば `missing` は出力側では必須になってしまう（既定値が入るため）が、送る側では任意。
 */
function buildJsonSchema(
  schema: ZodType,
  title: string,
  description: string
): Record<string, unknown> {
  const { $schema, ...body } = z.toJSONSchema(schema, { io: 'input' });
  // $schema / title / description を先頭に置く（拡張の開発者が最初に読む位置）
  return {
    $schema: $schema ?? 'https://json-schema.org/draft/2020-12/schema',
    title,
    description,
    ...body
  };
}

export function buildCollectedJsonSchema(): Record<string, unknown> {
  return buildJsonSchema(
    collectedEnvelopeSchema,
    'texture-archive 採録投函ボディ（collected envelope）',
    describeSchema('server/helpers/inbox/collectedSchema.ts の collectedEnvelopeSchema', [
      '既定値を持つ項目（missing / payload.creators / payload.tagNames）は送信時は任意で、',
      '省略するとサーバ側で空配列になります。',
      'purchase は買った商品にだけ付けます（買っていなければ省略）。price は**実際に支払った額**で、',
      '商品ページの表示価格（payload.price）とは別物なので混ぜないでください。',
      'purchase.purchasedAt はオフセット付き（Z または +09:00）、purchase.currency は ISO 4217 の',
      '大文字3文字コードです（記号 ¥ は不可）。通貨の制約は zod の refine で検証しており',
      'JSON Schema には出ないので、送る前に写像してください。'
    ])
  );
}

export function buildPaymentsJsonSchema(): Record<string, unknown> {
  return buildJsonSchema(
    paymentsEnvelopeSchema,
    'texture-archive 決済履歴投函ボディ（payments envelope）',
    describeSchema(
      'server/helpers/inbox/payments/paymentsSchema.ts の paymentsEnvelopeSchema（POST /api/inbox/payments）',
      [
        'payments は 0〜1,000 件（空の配列は可）。決済は 1 件ずつそのまま送り、期間にはしません。',
        '同じ投函の中の paymentId の重複は 400 になります（JSON Schema には出ない検証です）。',
        'paidAt はオフセット付き（Z または +09:00）。決済日は送られた文字列のオフセットでの日付です。',
        'amount は 0 以上の整数、currency は ISO 4217 の大文字 3 文字コード（記号 ¥ は不可。',
        '通貨の制約と extra の合計サイズ・キー数の上限は zod の refine で検証しており、',
        'JSON Schema には出ないので、送る前に満たしてください）。'
      ]
    )
  );
}

export function buildPlansJsonSchema(): Record<string, unknown> {
  return buildJsonSchema(
    plansEnvelopeSchema,
    'texture-archive プラン一覧投函ボディ（plans envelope）',
    describeSchema(
      'server/helpers/inbox/plans/plansSchema.ts の plansEnvelopeSchema（POST /api/inbox/plans）',
      [
        '1 投函 = クリエイター 1 人ぶん = その人の一覧の**全体**です。この投函に無いプランは',
        '「一覧から消えた」と扱われるので、部分送信しないでください。',
        'plans は 1〜50 件（空の配列は 400。読み取りに失敗したときは送らないでください）。',
        '同じ投函の中の plans[].externalId の重複は 400 になります（JSON Schema には出ない検証です）。',
        'fee は 0 以上の整数、currency は ISO 4217 の大文字 3 文字コード（記号 ¥ は不可。',
        '通貨の制約は zod の refine で検証しており、JSON Schema には出ないので、送る前に満たしてください）。',
        'image は base64（data: の頭は可）。この口だけ JSON 本文の上限は 16 MiB です。'
      ]
    )
  );
}

export function buildCreatorProfilesJsonSchema(): Record<string, unknown> {
  return buildJsonSchema(
    creatorProfileEnvelopeSchema,
    'texture-archive クリエイターのプロフィール投函ボディ（creator profile envelope）',
    describeSchema(
      'server/helpers/inbox/creatorProfiles/creatorProfilesSchema.ts の creatorProfileEnvelopeSchema（POST /api/inbox/creator-profiles）',
      [
        '1 投函 = クリエイター 1 人ぶんのプロフィールです。',
        'creator.links は http(s) の絶対 URL のみ（最大 30 件・1 要素 2,000 字まで）。スキーム無しの URL は 400 です。',
        '正規化後に重複した URL は 400 にせず、先に出たものだけが残ります',
        '（絶対 URL の制約と重複の畳み込みは zod の transform で処理しており、JSON Schema には出ません）。',
        'creator.description は 5,000 字まで（改行は保持されます）。',
        'creator.icon / creator.cover は base64（data: の頭は可）。形式・サイズはサーバーが判定します。',
        'この口だけ JSON 本文の上限は 6 MiB です。'
      ]
    )
  );
}

export function buildPublisherProfilesJsonSchema(): Record<string, unknown> {
  return buildJsonSchema(
    publisherProfileEnvelopeSchema,
    'texture-archive パブリッシャーのプロフィール投函ボディ（publisher profile envelope）',
    describeSchema(
      'server/helpers/inbox/publisherProfiles/publisherProfilesSchema.ts の publisherProfileEnvelopeSchema（POST /api/inbox/publisher-profiles）',
      [
        '1 投函 = パブリッシャー（サークル）1 件ぶんのプロフィールです。',
        'publisher.name / nameReading はサイトの表記のまま送ります（読みのカタカナ・ひらがなは揃えません）。',
        'publisher.icon は base64（data: の頭は可）。形式・サイズはサーバーが判定します。',
        'アイコンの無いパブリッシャーでは icon を省略してください（省略すると前に送った画像が残ります）。',
        'cover は受けません（送ると 400）。JSON 本文の上限は他の口と共通の 3 MiB です。'
      ]
    )
  );
}

export function buildOwnedElsewhereJsonSchema(): Record<string, unknown> {
  return buildJsonSchema(
    ownedElsewhereQuerySchema,
    'texture-archive 別のサイトで持っている作品の照会ボディ（owned-elsewhere query）',
    describeSchema(
      'server/helpers/inbox/ownedElsewhere/ownedElsewhereSchema.ts の ownedElsewhereQuerySchema（POST /api/inbox/owned-elsewhere）',
      [
        '1 回の照会は作品 1〜50 件。応答は works と同じ順の results です（金額は返しません）。',
        'platform / externalId / title は必須で、他の項目は分かるものだけ送ってください。',
        '各文字列は採録の投函と同じ制約（前後の空白は除かれ、空文字は不可、200 文字以内）です。'
      ]
    )
  );
}

/**
 * 書き出すファイル内容（文字列）を作る。
 *
 * prettier を通すのは冪等性のため。`JSON.stringify` は配列を必ず縦に開くが prettier は
 * 100 桁に収まる配列を1行へ畳む（`required` がまさにそれ）。素の stringify を書き出すと
 * `prettier --write` のたびに差分が出て、次の生成でまた戻る＝生成のたびに git が汚れる。
 * 生成側で同じ整形を通しておけば、何度流しても、いつ整形しても同じ内容になる。
 * 末尾改行も prettier が付ける。
 */
async function renderSchemaFile(
  dest: string,
  build: () => Record<string, unknown>
): Promise<string> {
  const json = JSON.stringify(build(), null, 2);
  const options = await resolveConfig(dest);
  return format(json, { ...options, filepath: dest });
}

export async function renderCollectedSchemaFile(): Promise<string> {
  return renderSchemaFile(COLLECTED_SCHEMA_PATH, buildCollectedJsonSchema);
}

export async function renderPaymentsSchemaFile(): Promise<string> {
  return renderSchemaFile(PAYMENTS_SCHEMA_PATH, buildPaymentsJsonSchema);
}

export async function renderPlansSchemaFile(): Promise<string> {
  return renderSchemaFile(PLANS_SCHEMA_PATH, buildPlansJsonSchema);
}

export async function renderCreatorProfilesSchemaFile(): Promise<string> {
  return renderSchemaFile(CREATOR_PROFILES_SCHEMA_PATH, buildCreatorProfilesJsonSchema);
}

export async function renderPublisherProfilesSchemaFile(): Promise<string> {
  return renderSchemaFile(PUBLISHER_PROFILES_SCHEMA_PATH, buildPublisherProfilesJsonSchema);
}

export async function renderOwnedElsewhereSchemaFile(): Promise<string> {
  return renderSchemaFile(OWNED_ELSEWHERE_SCHEMA_PATH, buildOwnedElsewhereJsonSchema);
}

async function main(): Promise<void> {
  const outputs: Array<[string, () => Promise<string>]> = [
    [COLLECTED_SCHEMA_PATH, renderCollectedSchemaFile],
    [PAYMENTS_SCHEMA_PATH, renderPaymentsSchemaFile],
    [PLANS_SCHEMA_PATH, renderPlansSchemaFile],
    [CREATOR_PROFILES_SCHEMA_PATH, renderCreatorProfilesSchemaFile],
    [PUBLISHER_PROFILES_SCHEMA_PATH, renderPublisherProfilesSchemaFile],
    [OWNED_ELSEWHERE_SCHEMA_PATH, renderOwnedElsewhereSchemaFile]
  ];
  for (const [dest, render] of outputs) {
    await writeFile(dest, await render(), 'utf-8');
    logger.info('inbox-schema', 'JSON Schema を書き出しました', { dest });
  }
}

/**
 * 契約テストがこのファイルを import するため、直接実行された時だけ書き出す
 * （import しただけでリポジトリのファイルが書き換わらないようにする）。
 */
function isDirectRun(): boolean {
  const entry = process.argv[1];
  return typeof entry === 'string' && path.resolve(entry) === path.resolve(__filename);
}

if (isDirectRun()) {
  main().catch((err) => {
    logger.error('inbox-schema', 'JSON Schema の書き出しに失敗しました', err);
    process.exitCode = 1;
  });
}
