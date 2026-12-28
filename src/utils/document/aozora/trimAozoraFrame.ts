// 青空文庫 txt の枠組み（冒頭の記号説明ブロック / 末尾の奥付）除去

// 青空文庫の記号説明は 55 連ハイフン行のペアで囲まれる（多少の変種を許容して 10 連以上）
const RULE_LINE_RE = /^-{10,}$/;
// 記号説明ブロックはファイル冒頭付近にのみ現れる（本文中の罫線との誤爆防止）
const RULE_SEARCH_LIMIT = 30;

export function trimAozoraFrame(text: string): string {
  let lines = text.split('\n');
  const first = lines.findIndex((l, i) => i < RULE_SEARCH_LIMIT && RULE_LINE_RE.test(l));
  if (first >= 0) {
    const second = lines.findIndex((l, i) => i > first && RULE_LINE_RE.test(l));
    if (second > first) lines = [...lines.slice(0, first), ...lines.slice(second + 1)];
  }
  const colophon = lines.findIndex(l => /^底本[：:]/.test(l));
  if (colophon >= 0) lines = lines.slice(0, colophon);
  // 奥付除去で残る末尾の空行は正準形に含めない
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}
