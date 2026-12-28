interface MatchedAliasHintProps {
  /** 別名一致で候補に出たときの、その別名。未指定なら何も描画しない */
  matchedAlias: string | undefined;
}

/**
 * 「（旧: ○○）」の補足。候補ピッカー（`EntitySuggestionRow` / `EntityPickerCompactList`）と
 * ヘッダー検索（`SuggestionPeopleSection` / `SuggestionSeriesSection`）が使う。
 * 見た目・文言が食い違わないようここへ寄せる。
 */
export function MatchedAliasHint({ matchedAlias }: MatchedAliasHintProps) {
  if (matchedAlias === undefined) return null;
  return <span className='ml-1.5 text-xs text-muted-foreground'>（旧: {matchedAlias}）</span>;
}
