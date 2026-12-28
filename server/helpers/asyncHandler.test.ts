// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { asyncHandler } from './asyncHandler';

const mockReq = {} as Request;
const mockRes = {} as Response;

describe('asyncHandler', () => {
  it('正常系で fn が呼ばれる', async () => {
    const fn = vi.fn().mockResolvedValue(undefined);
    const next = vi.fn();
    const handler = asyncHandler(fn);

    await handler(mockReq, mockRes, next as NextFunction);

    expect(fn).toHaveBeenCalledWith(mockReq, mockRes, next);
    expect(next).not.toHaveBeenCalled();
  });

  it('Promise reject 時に next(err) が呼ばれる', async () => {
    const err = new Error('boom');
    const fn = vi.fn().mockRejectedValue(err);
    const next = vi.fn();
    const handler = asyncHandler(fn);

    await handler(mockReq, mockRes, next as NextFunction);

    expect(next).toHaveBeenCalledWith(err);
  });
});
