import { inspect } from 'node:util';

type LogContext = Record<string, unknown>;

function shouldLog(): boolean {
  return process.env.NODE_ENV !== 'test';
}

function prefix(level: string, mod: string): string {
  return `[${new Date().toISOString()}] [${level}] [${mod}]`;
}

/**
 * 付加情報を 1 行の文字列にする。console に任せると長いものが折り返され、行ごとに時刻を付ける
 * コンテナのログ画面で 1 件が何行にも割れる。例外のスタックだけは複数行のまま残る。
 */
function formatContext(ctx: LogContext, stream: NodeJS.WriteStream): string {
  return inspect(ctx, { compact: true, breakLength: Infinity, colors: stream.isTTY });
}

export const logger = {
  info(mod: string, msg: string, ctx?: LogContext): void {
    if (!shouldLog()) return;
    if (ctx) console.log(prefix('INFO', mod), msg, formatContext(ctx, process.stdout));
    else console.log(prefix('INFO', mod), msg);
  },
  warn(mod: string, msg: string, ctx?: LogContext): void {
    if (!shouldLog()) return;
    if (ctx) console.warn(prefix('WARN', mod), msg, formatContext(ctx, process.stderr));
    else console.warn(prefix('WARN', mod), msg);
  },
  error(mod: string, msg: string, err?: unknown, ctx?: LogContext): void {
    console.error(prefix('ERROR', mod), msg, { ...ctx, err });
  }
};
