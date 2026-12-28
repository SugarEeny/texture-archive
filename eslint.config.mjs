import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // `.claude/worktrees` はエージェントが作る**リポジトリ丸ごとの作業コピー**（git も
  // .git/info/exclude で除外している）。`eslint .` の対象に入ると、他所の作業中コードの
  // 指摘がこのリポジトリの lint を赤くする（実際に起きた）。
  {
    ignores: [
      'dist',
      'dist-electron',
      'node_modules',
      'docs',
      'src/generated/prisma',
      '.claude/worktrees'
    ]
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx,mts}'],
    // CLI フラグではなく config で指定する（useViewerOrchestrator の per-file off を有効にするため）
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-explicit-any': 'warn',
      // `_` プレフィクスは「意図的に未使用」の規約（Express エラーハンドラの必須4引数、
      // omit 用の分割代入など、削除できない束縛に使う）
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_'
        }
      ]
    }
  },
  {
    // ログは構造化ロガー（src/utils/logger.ts・server/helpers/logger.ts）経由に統一する。
    // 直書きできるのはロガー本体と、テストの出力を絞る setup だけ
    files: ['src/**/*.{ts,tsx}', 'server/**/*.ts'],
    ignores: ['src/utils/logger.ts', 'server/helpers/logger.ts', 'src/test/setup.ts'],
    rules: { 'no-console': 'error' }
  },
  {
    // viewer はオーケストレータオブジェクト（ref を内包する orch 等）経由の受け渡しが
    // 本質で、v6 の refs ルールがプロパティアクセス全体を連鎖誤検知するため off。
    // viewer 以外のディレクトリでは error のまま維持する
    files: ['src/components/viewer/**', 'src/hooks/viewer/**'],
    rules: { 'react-hooks/refs': 'off' }
  },
  {
    // shadcn/ui 生成物は直接編集不可（npx shadcn add 管理）のため、
    // variants 等の非コンポーネント export を是正できない
    files: ['src/components/ui/**'],
    rules: { 'react-refresh/only-export-components': 'off' }
  },
  {
    // test-utils はテスト専用ヘルパで fast refresh の対象外
    // （mock コンポーネントとファクトリ関数の同居を許可する）
    files: ['src/test-utils/**'],
    rules: { 'react-refresh/only-export-components': 'off' }
  },
  {
    // `beforeEach(() => mock.mockReset())` は mock 自身を返し、vitest は返った関数を
    // 後片付けとして呼ぶ（rejection を仕込んだ mock だとテストの外へ漏れる。docs/lessons.md）
    files: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.name=/^(beforeEach|afterEach|beforeAll|afterAll)$/] > ArrowFunctionExpression[body.type='CallExpression'][body.callee.type='MemberExpression'][body.callee.property.name=/^mock/]",
          message:
            '前後処理のフックで mock を返さない（vitest が後片付けとして呼ぶ）。`() => { mock.mockReset(); }` と波括弧で書く'
        }
      ]
    }
  },
  {
    // lint:lines（eslint.lines.config.mjs）用の max-lines 免除コメントを
    // main lint 側で unused directive として報告しない
    files: ['src/hooks/viewer/useViewerOrchestrator.ts'],
    linterOptions: { reportUnusedDisableDirectives: 'off' }
  },
  {
    // 統計の時間軸はプロセス TZ に依存してはいけない。本番は Docker（TZ 未設定＝UTC）、
    // 開発機は JST なので、ローカル時刻を読む Date メソッドを使うと同じデータが
    // ヒートマップ上で丸1日ずれる。オフセットを足した瞬間を作って getUTC* で読む
    // （server/helpers/stats/dayBoundary.ts）に統一する
    // 採録の決済履歴の畳み込み（server/helpers/inbox/payments）も同じ理由で対象にする
    // 契約の期間の日付関数（server/helpers/subscriptionContracts/contractPeriod.ts）も同じ理由で対象にする
    // 作品が世に出た日付と日時（server/helpers/releaseDateTime.ts）も同じ理由で対象にする
    files: [
      'server/helpers/stats/**/*.ts',
      'server/helpers/inbox/payments/**/*.ts',
      'server/helpers/subscriptionContracts/contractPeriod.ts',
      'server/helpers/releaseDateTime.ts'
    ],
    rules: {
      'no-restricted-properties': [
        'error',
        ...['getHours', 'getMinutes', 'getDate', 'getMonth', 'getFullYear', 'getDay'].map((p) => ({
          property: p,
          message: `統計では TZ 依存の ${p}() を使わない。dayBoundary.ts の toStatDay/statDayParts 経由で getUTC* を使うこと`
        })),
        {
          property: 'toLocaleDateString',
          message: '統計では toLocaleDateString を使わない（プロセス TZ とロケールに依存する）'
        }
      ]
    }
  }
);
