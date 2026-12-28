import type { ApiScope } from '../apiScopes';

/** ルール表（`apiScopeRules.ts`）と節ごとのファイルが共有する型と部品 */

/** メソッド集合。`'*'` は全メソッド（TUS のように PATCH/HEAD/DELETE が透過する経路用） */
export type Methods = readonly string[] | '*';

export interface ScopeRule {
  methods: Methods;
  re: RegExp;
  scope: ApiScope;
}

export const GET = ['GET', 'HEAD'] as const;
export const WRITE = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** `:id` 相当。数値 id を前提に厳格化する（writeGuard.ts の NUM と同じ方針） */
export const N = '\\d+';

/** Dashboard.id は cuid（数値でない）。writeGuard.ts の CUID と同じ文字集合に揃える */
export const CUID = '[A-Za-z0-9_-]+';
