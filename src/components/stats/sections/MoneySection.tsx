import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { StatTile } from '../StatTile';
import { formatCount } from '../statsFormat';
import { SectionGroup, SectionSkeleton } from './SectionFrame';
import { MoneyCostPerHourList } from './MoneyCostPerHourList';
import { MoneyShareList } from './MoneyShareList';
import { MoneySpendingChart } from './MoneySpendingChart';
import { MoneySubscriptionBlock } from './MoneySubscriptionBlock';
import { MoneyUnreadMeter } from './MoneyUnreadMeter';
import { formatDiscountRate, formatYen } from './moneyFormat';
import type { SpendingAxis } from './spendingAxis';
import type { StatsMoney } from '../../../services/api';

interface MoneySectionProps {
  data: StatsMoney | null;
  isLoading?: boolean;
  /** 見せてよい失敗だけ（403 はここに来ない） */
  error?: string | null;
  /**
   * 権限不足。**エラーではなく「節ごと出さない」の合図**。
   * `/stats/money` は admin 限定なので、一般ユーザーでは常にこれが立つ。
   */
  forbidden?: boolean;
}

/**
 * 金銭・コスパの節。
 *
 * ## 非 admin では節ごと消す
 * `useStatsMoney` は 403 を error ではなく `forbidden` にして返す（`useStatsResource`）。
 * ここで「表示できません」等を出すと、**購入額という情報が存在すること自体**が
 * 一般ユーザーに伝わってしまう。見出しもプレースホルダーも出さず、丸ごと消すこと。
 * 取得済みの data が残っていても forbidden が優先される（期間切り替えで admin 権限を
 * 失った場合に古い金額を映さないため）。
 *
 * ## 空の扱い
 * 買った記録が 1 件も無い蔵書では ¥0 のタイルが並ぶだけなので節ごと畳む。
 * 内訳（グラフ・コスパ・シェア）は各子部品が自分で空判定して null を返す。
 */
export function MoneySection({
  data,
  isLoading = false,
  error = null,
  forbidden = false
}: MoneySectionProps) {
  if (forbidden) return null;
  if (data) return hasSpending(data) ? <MoneyBody money={data} /> : null;
  // 見出しを持たないスケルトン。403 が返るまでの一瞬でも節名を見せない
  if (isLoading) return <SectionSkeleton height={180} />;
  if (error) {
    return (
      <p className='rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground'>
        {error}
      </p>
    );
  }
  return null;
}

/** 支出まわりに 1 つでも中身があるか（無ければ節ごと畳む） */
function hasSpending(money: StatsMoney): boolean {
  const { savings, unread, costPerHour } = money;
  return (
    money.paidTotal > 0 ||
    money.monthly.length > 0 ||
    savings.contentCount > 0 ||
    unread.totalAmount > 0 ||
    unread.totalCount > 0 ||
    costPerHour.best.length > 0 ||
    costPerHour.worst.length > 0 ||
    money.publisherShare.length > 0 ||
    money.creatorShare.length > 0 ||
    // 定額サービスしか使っていない蔵書では上の条件が全部 false になる
    money.subscriptionTotal > 0 ||
    money.running.activeCount > 0 ||
    money.contractTimeline.length > 0
  );
}

/**
 * 期間セレクタが「全期間」以外か。
 *
 * サーバーは全期間を固定値（1970-01-01 / 9999-12-31）で持っており、レスポンスの
 * envelope はその値をそのまま echo する。**期間を絞ると分子（支払）だけが削れて
 * 分母（閲覧時間）は全期間のまま**なので、サブスクのコスパに但し書きが要る。
 */
function isPeriodLimited(money: StatsMoney): boolean {
  return !(money.from.startsWith('1970-01-01') && money.to.startsWith('9999-12-31'));
}

function MoneyBody({ money }: { money: StatsMoney }) {
  const { savings, unread, costPerHour, publisherShare, creatorShare } = money;
  const hasCostPerHour = costPerHour.best.length > 0 || costPerHour.worst.length > 0;
  const hasShare = publisherShare.length > 0 || creatorShare.length > 0;
  // 年次は同じレスポンスに同梱されているので、切り替えても取り直さない（節ローカルで持てる）
  const [axis, setAxis] = useState<SpendingAxis>('month');

  return (
    <SectionGroup title='金銭・コスパ' icon={Wallet} note='購入 + サブスクリプション'>
      <div className='grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3'>
        <StatTile label='総支出' value={formatYen(money.grandTotal)} hint='購入とサブスクの合計' />
        <StatTile
          label='購入額'
          value={formatYen(money.paidTotal)}
          hint={`${formatCount(savings.contentCount)}件の購入`}
        />
        <StatTile
          label='サブスク'
          value={formatYen(money.subscriptionTotal)}
          hint='契約への課金の合計（作品には割り振らない）'
        />
        <StatTile
          label='セールで浮いた額'
          value={formatYen(savings.savedTotal)}
          // 割引率はサーバーの加重平均をそのまま出す（savedTotal / listTotal で計算し直さない）
          hint={`サブスクは含まない・平均割引率 ${formatDiscountRate(savings.averageDiscountRate)}（定価 ${formatYen(savings.listTotal)}）`}
        />
        <MoneyUnreadMeter unread={unread} />
      </div>

      <MoneySpendingChart
        monthly={money.monthly}
        yearly={money.yearly}
        axis={axis}
        onAxisChange={setAxis}
      />

      <MoneySubscriptionBlock money={money} periodLimited={isPeriodLimited(money)} />

      {hasCostPerHour && (
        <div className='grid grid-cols-1 gap-3 lg:grid-cols-2'>
          <MoneyCostPerHourList
            title='元が取れた順'
            description='1時間あたりの単価が安い作品'
            entries={costPerHour.best}
          />
          <MoneyCostPerHourList
            title='高くついた順'
            description='1時間あたりの単価が高い作品'
            entries={costPerHour.worst}
          />
        </div>
      )}

      {hasShare && (
        <div className='grid grid-cols-1 gap-3 lg:grid-cols-2'>
          <MoneyShareList
            title='パブリッシャー別'
            entries={publisherShare}
            // サブスクの支払いは契約に紐づき作品を持たないので、この形には構造上載らない
            note='購入分のみ（サブスクの支払いは作品に紐づかない）'
          />
          <MoneyShareList
            title='クリエイター別'
            entries={creatorShare}
            note='購入分のみ。複数のクリエイターがいる作品は各クリエイターに満額を計上するため、合計は購入額と一致しない'
          />
        </div>
      )}
    </SectionGroup>
  );
}
