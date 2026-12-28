// クリエイターの確定（`POST /inbox/creators/confirm`）の結果を、一文にする純関数。
import type { CreatorConfirmResponse } from '../../../server/helpers/inbox/creators/creatorInboxDtoTypes';

function joinJa(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join('、')}と${parts[parts.length - 1]}`;
}

/** 反映したプロフィールとプランの登録を並べる。結べなかったプランがあれば名前を添える */
export function describeCreatorConfirmResult(res: CreatorConfirmResponse): string {
  const reflected: string[] = [];
  if (res.profile?.icon === 'written') reflected.push('アイコン');
  if (res.profile?.cover === 'written') reflected.push('カバー');
  if (res.profile?.adult === 'written') reflected.push('成人向け');
  if (res.profile && res.profile.linksAdded > 0)
    reflected.push(`リンク ${res.profile.linksAdded} 件`);

  const registered = res.plans.created + res.plans.bound;
  const conflicts = res.plans.conflicts;

  const parts: string[] = [];
  if (reflected.length > 0) parts.push(`${joinJa(reflected)}を反映`);
  if (registered > 0) parts.push(`プラン ${registered} 件を登録`);

  let text = parts.length > 0 ? `${parts.join('し、')}しました` : '対応づけを確定しました';
  if (conflicts.length > 0) {
    const names = conflicts.map((c) => c.name).join('、');
    text += `。${conflicts.length} 件は結べませんでした（${names}）`;
  }
  return text;
}
