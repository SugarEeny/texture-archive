// 行数規約の「絶対上限」を機械強制する専用設定（npm run lint:lines）。
// 既存 eslint.config.mjs は lint 負債で赤のため、行数ゲートを独立して
// グリーン維持できるよう分離している。目安値（警戒閾値）の警告は
// ta-code-auditor が担当する。閾値の根拠は CLAUDE.md「行数規約（2段階制）」。
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

const maxLines = (max) => ({
  'max-lines': ['error', { max, skipBlankLines: true, skipComments: true }]
});

export default [
  {
    files: ['**/*.{ts,tsx,mts}'],
    languageOptions: { parser: tseslint.parser },
    // 本 config は max-lines 専用。他ルール向け disable directive の未使用警告は
    // 本体 lint (eslint.config.mjs) の責務なのでここでは報告しない
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    // 既存ソースのインライン disable コメントが参照するプラグインを登録
    // （未登録だと "Definition for rule ... was not found" になるため）
    plugins: {
      'react-hooks': reactHooks,
      '@typescript-eslint': tseslint.plugin
    }
  },
  {
    ignores: [
      'src/components/ui/**', // shadcn 生成物
      '**/*.test.*',
      'src/test-utils/**',
      'server/test/**'
    ]
  },
  {
    files: ['src/components/**/*.tsx'],
    rules: maxLines(250)
  },
  {
    files: ['src/pages/**/*.{ts,tsx}'],
    rules: maxLines(300)
  },
  {
    files: [
      'src/hooks/**/*.{ts,tsx}',
      'src/contexts/**/*.{ts,tsx}',
      'src/services/**/*.ts',
      // ダッシュボードの除外を解除した際に、src/utils だけ絶対上限が効いていないと分かった。
      // ロジックの置き場としてはフック / サービスと同格なので同じ 300 行枠に載せる
      'src/utils/**/*.ts',
      // src/types も同じ抜けが残っていた（ui.ts が実効299行まで育つまで気付けなかった）。
      // 型定義もドメインごとに分けて読める大きさに保つ対象なので同じ枠に載せる
      'src/types/**/*.ts'
    ],
    rules: maxLines(300)
  },
  {
    files: ['server/**/*.ts'],
    rules: maxLines(400)
  },
  {
    // seed の作品ファイル生成（開発専用）。フック / サービスと同じ 300 行枠。
    // prisma/seed.ts 本体は定義の羅列なので対象にしない
    files: ['prisma/seedFiles/**/*.{ts,mts}'],
    rules: maxLines(300)
  }
];
