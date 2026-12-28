/**
 * パブリッシャーの取り込み（`/inbox/publishers`）の応答の型。届いたプロフィール（CollectedPublisherProfile）
 * 1 件を 1 行にし、サイト上の ID と Publisher の対応（CollectedSitePublisher）を人が確定する画面に使う。
 * **Prisma もサーバーの他のモジュールも値では import しない純粋な型ファイル**（`creatorInboxDtoTypes.ts` と同じ規約）。
 * フロントの API クライアントとサーバーのルートが同じ型を import する（写すと片方だけ増えて実機で落ちる）。
 */

/** Publisher の参照（id と本名） */
export interface PublisherRefDto {
  id: number;
  name: string;
}

/** 届いた名前で引けた Publisher の候補。本名の一致が別名の一致より先 */
export interface PublisherCandidateDto extends PublisherRefDto {
  via: 'name' | 'alias';
}

/**
 * 「確定で入る項目」を判定する材料（受け皿の行の値）。
 * 人が別の Publisher を選んだとき、フロントが同じ判定（`planPublisherFill`）をやり直すために返す
 */
export interface PublisherFillBasis {
  /** 受け皿に画像があるか */
  hasIcon: boolean;
  /** 受け皿の読み。送られなければ null */
  nameReading: string | null;
  /** 前に反映した先の Publisher。まだ反映していなければ null */
  reflectedPublisherId: number | null;
  /** 反映先へ埋めた画像が、今届いている画像と同じか（印の sha256 そのものは出さない） */
  iconRemembered: boolean;
  /** 反映先へ最後に埋めた読み */
  reflectedNameReading: string | null;
}

/** 確定したら Publisher へ入る項目。入らないものは false */
export interface PublisherFillDto {
  icon: boolean;
  nameReading: boolean;
}

/** 届いたプロフィール 1 件。表の 1 行 */
export interface PublisherInboxItem {
  /** 受け皿（CollectedPublisherProfile）の id */
  profileId: number;
  platformId: number;
  platform: string;
  /** サイト上のパブリッシャー ID（採録の `payload.publisherExternalId` と同じもの） */
  externalId: string;
  name: string;
  nameReading: string | null;
  /** 受け皿の画像の配信 URL（`/api/inbox/publisher-profiles/:id/icon?v=…`）。無ければ null */
  iconUrl: string | null;
  /** 最後に届いた時刻（ISO） */
  lastSeenAt: string;
  /** 覚えた対応。null なら未確定 */
  remembered: PublisherRefDto | null;
  /** 名前で引けた候補。未確定の行だけ引く（確定済みは null） */
  candidate: PublisherCandidateDto | null;
  /** 既定の対応先（remembered ?? candidate）へ確定したら入る項目。対応先が無ければ null */
  fill: PublisherFillDto | null;
  fillBasis: PublisherFillBasis;
}

/** `GET /inbox/publishers`。未確定・確定済みの両方を返し、絞り込みは画面でする */
export interface PublisherInboxResponse {
  items: PublisherInboxItem[];
}
