import { useEffect, useState } from 'react';
import { Button } from '../../../ui/button';
import { ChoiceCardGroup } from '../../../common/ChoiceCardGroup';
import { SettingSwitchRow } from '../../../viewer/SettingSwitchRow';
import { SettingValueStepper } from '../../../contents/SettingValueStepper';
import { ContentPickerDialog } from '../../ContentPickerDialog';
import { fetchContentDetail } from '../../../../utils/contentDetailCache';
import { logger } from '../../../../utils/logger';
import type { ContentSingleWidget } from '../../../../types/dashboard';
import type { WidgetFieldsPropsFor } from './types';

/**
 * 単体作品ウィジェットの設定。ContentListFields と同じく **値と onPatch しか知らない**
 * （書き戻しは SelectionPanel の責務）。
 *
 * **絞り込み条件（query）の編集 UI はまだ持たない**: 作品一覧のフィルタドロワーは
 * URL クエリと結びついた大きな部品で、ここへ埋め込むには切り出しが要る。
 * 当面スライドショーは「全作品から件数分」を回す用途で足りるため、件数と並び順だけ出す。
 * → 将来: 作品一覧の絞り込み UI を共通化してここから呼ぶ（ContentListFields も同じ課題）。
 */

/** 選択肢の値をウィジェットの型へ突き合わせる型。onChange 側の `as` の裏付けになる */
type Options<K extends keyof ContentSingleWidget> = {
  value: ContentSingleWidget[K];
  label: string;
  description: string;
}[];

const MODE_OPTIONS = [
  { value: 'fixed', label: '固定', description: '選んだ1作品をずっと飾る' },
  { value: 'slideshow', label: 'スライドショー', description: '複数の作品を順に切り替える' }
] satisfies Options<'mode'>;

const ORDER_OPTIONS = [
  { value: 'sequential', label: '順番に', description: '並び替えの順そのまま' },
  { value: 'random', label: 'ランダム', description: '開くたびに順番を混ぜる' }
] satisfies Options<'order'>;

const TRANSITION_OPTIONS = [
  { value: 'none', label: 'なし', description: 'すぐ入れ替える' },
  { value: 'fade', label: 'フェード', description: 'ゆっくり重ねる' },
  { value: 'slide', label: 'スライド', description: '横から送り込む' }
] satisfies Options<'transition'>;

const FIT_OPTIONS = [
  { value: 'cover', label: '切り抜き', description: '箱いっぱいに広げる' },
  { value: 'contain', label: '全体表示', description: '余白ができても全体を見せる' }
] satisfies Options<'fit'>;

/**
 * 切り替え間隔の刻み(秒)。上限が 3600 秒なので 1 秒刻みでは実用にならない。
 * 下限 3 秒からは 3→8→13… と刻まれるが、スライドショーの体感は数秒単位で十分粗い。
 */
const INTERVAL_STEP_SEC = 5;

/**
 * 固定表示で選ばれている作品の名前。取得できるまで / 失敗時は ID を出す（何も出ないより手掛かりになる）。
 *
 * ウィジェット本体（ContentSingleWidget）も同じ作品を要るので、取得は dedup 経由にする
 * — 素で叩くと、選択して設定を開いた瞬間に同じ GET が2本並ぶ。
 */
function useSelectedContentTitle(contentId: number | null): string | null {
  const [resolved, setResolved] = useState<{ id: number; title: string } | null>(null);

  useEffect(() => {
    if (contentId === null) return;
    let cancelled = false;
    fetchContentDetail(contentId)
      .then((detail) => {
        if (!cancelled) setResolved({ id: contentId, title: detail.title });
      })
      .catch((err: unknown) => {
        logger.error('dashboard', '選択中の作品名の取得に失敗しました', err, { contentId });
      });
    return () => {
      cancelled = true;
    };
  }, [contentId]);

  return resolved?.id === contentId ? resolved.title : null;
}

/** 固定表示の「どの作品を飾るか」。選択中の名前と選び直しボタンを1枠にまとめる */
function FixedContentRow({
  contentId,
  onSelect
}: {
  contentId: number | null;
  onSelect: (id: number) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const title = useSelectedContentTitle(contentId);

  return (
    <div className='space-y-2 rounded-xl border border-border p-4'>
      <p className='text-sm font-medium'>飾る作品</p>
      <p className='line-clamp-2 text-xs text-muted-foreground'>
        {contentId === null ? 'まだ選ばれていません' : (title ?? `#${contentId}`)}
      </p>
      <Button
        type='button'
        variant='outline'
        className='w-full'
        onClick={() => setPickerOpen(true)}
      >
        作品を選ぶ
      </Button>
      <ContentPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        selectedId={contentId}
        onSelect={onSelect}
      />
    </div>
  );
}

export function ContentSingleFields({
  widget,
  onPatch
}: WidgetFieldsPropsFor<ContentSingleWidget>) {
  return (
    <div className='space-y-4'>
      <ChoiceCardGroup
        label='表示のしかた'
        value={widget.mode}
        onChange={(v) => onPatch({ mode: v as ContentSingleWidget['mode'] })}
        options={MODE_OPTIONS}
      />

      {widget.mode === 'fixed' ? (
        <FixedContentRow
          contentId={widget.contentId}
          onSelect={(contentId) => onPatch({ contentId })}
        />
      ) : (
        <>
          <SettingValueStepper
            label='候補の件数'
            value={widget.limit}
            min={1}
            max={100}
            onChange={(v) => onPatch({ limit: v })}
          />
          <ChoiceCardGroup
            label='順番'
            value={widget.order}
            onChange={(v) => onPatch({ order: v as ContentSingleWidget['order'] })}
            options={ORDER_OPTIONS}
          />
          <SettingValueStepper
            label='切り替え間隔'
            value={widget.intervalSec}
            min={3}
            max={3600}
            step={INTERVAL_STEP_SEC}
            unit='秒'
            onChange={(v) => onPatch({ intervalSec: v })}
          />
          <ChoiceCardGroup
            label='切り替え効果'
            value={widget.transition}
            onChange={(v) => onPatch({ transition: v as ContentSingleWidget['transition'] })}
            options={TRANSITION_OPTIONS}
            description='「動きを減らす」設定の端末では自動で静止します'
          />
        </>
      )}

      <ChoiceCardGroup
        label='画像の収め方'
        value={widget.fit}
        onChange={(v) => onPatch({ fit: v as ContentSingleWidget['fit'] })}
        options={FIT_OPTIONS}
      />
      <SettingSwitchRow
        label='タイトルを表示'
        description='サムネイルの下端に重ねて出す'
        checked={widget.showTitle}
        onChange={(v) => onPatch({ showTitle: v })}
      />
    </div>
  );
}
