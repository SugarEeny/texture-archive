import express from 'express';

/**
 * 画像の生バイト列を受ける `express.raw`（上限 50MB）。
 *
 * `type: '*\/*'` にしてはいけない。zip の中身から作った表紙のような「型の無い Blob」を
 * fetch で送ると Content-Type ヘッダーが付かず、`'*\/*'` は Content-Type の無い要求に
 * 一致しないため本文が読まれず `req.body` が undefined のままになる（サムネイルが付かない）。
 * 関数で常に true を返し、Content-Type が無くても本文を読む。
 */
export function rawImageBody() {
  return express.raw({ type: () => true, limit: '50mb' });
}
