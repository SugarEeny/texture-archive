import type { CompletionListItem } from '../../types/ui';
import { completionCardLabel } from '../../utils/completionDisplay';
import { isViewerSupported } from '../../utils/variantDisplay';
import { CompletionCardCaption, CompletionCardThumb } from './CompletionCardBody';
import { COMPLETION_CARD } from './completionCardStyles';

interface Props {
  item: CompletionListItem;
  contentTypeNames: ReadonlyMap<string, string>;
  onClick: () => void;
}

/** 読了画面の関連作品カード。非対応形式は詳細ページへ飛ぶことをチップで示す */
export function CompletionCard({ item, contentTypeNames, onClick }: Props) {
  return (
    <button type='button' onClick={onClick} className={`group ${COMPLETION_CARD} cursor-pointer`}>
      <CompletionCardThumb
        src={item.thumbnailUrl}
        alt={item.title}
        contentTypeId={item.contentTypeId}
        opensInViewer={isViewerSupported(item.contentTypeId)}
      />
      <CompletionCardCaption
        label={completionCardLabel(item, contentTypeNames)}
        title={item.title}
      />
    </button>
  );
}
