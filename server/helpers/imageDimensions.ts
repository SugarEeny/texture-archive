import { openSharp } from './openSharp';

export async function getImageDimensions(
  buffer: Buffer
): Promise<{ width: number | null; height: number | null }> {
  try {
    const { width, height } = await openSharp(buffer).metadata();
    return { width: width ?? null, height: height ?? null };
  } catch {
    return { width: null, height: null };
  }
}
