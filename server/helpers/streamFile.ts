import * as fs from 'fs';
import type { Request, Response } from 'express';
import { parseRangeHeader } from './video/range';

/** Range 対応でファイルをストリームする（範囲指定時は 206、未指定は 200 全体） */
export function streamFile(req: Request, res: Response, absolutePath: string, mime: string): void {
  const size = fs.statSync(absolutePath).size;
  const range = parseRangeHeader(req.headers.range, size);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', mime);
  if (!range) {
    res.setHeader('Content-Length', String(size));
    fs.createReadStream(absolutePath).pipe(res);
    return;
  }
  res.status(206);
  res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
  res.setHeader('Content-Length', String(range.end - range.start + 1));
  fs.createReadStream(absolutePath, { start: range.start, end: range.end }).pipe(res);
}
