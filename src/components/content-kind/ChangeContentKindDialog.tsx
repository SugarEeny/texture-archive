import type { KindChangeResponse } from '../../../server/routes/contents/kindChangeTypes';
import { EntitySuggestionsProvider } from '../../contexts/EntitySuggestionsProvider';
import type { ContentDetail } from '../../types/ui';
import { ChangeContentKindBody } from './ChangeContentKindBody';

interface Props {
  /** 種類を変える作品（本体のみ）。開いたときの値を初期値にする */
  detail: ContentDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 付け替えに成功した。遷移（新しい種類の編集画面へ）は呼び出し側が行う */
  onChanged: (result: KindChangeResponse) => void;
}

/**
 * 「作品の種類を変える」ダイアログ。admin だけが開く。
 * 開いたときだけ本体をマウントする（入力・選択・エラーは閉じるたびに捨てる）。
 * 作者の候補は開いたときに取り直すので、ここで EntitySuggestionsProvider を張る
 */
export function ChangeContentKindDialog({ detail, open, onOpenChange, onChanged }: Props) {
  if (!open) return null;
  return (
    <EntitySuggestionsProvider>
      <ChangeContentKindBody
        detail={detail}
        onClose={() => onOpenChange(false)}
        onChanged={onChanged}
      />
    </EntitySuggestionsProvider>
  );
}
