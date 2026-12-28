type LogContext = Record<string, unknown>;

function shouldLog(): boolean {
  // フロント tsconfig に node 型がないため globalThis 経由で process を参照する
  const proc = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process;
  return proc === undefined || proc.env?.NODE_ENV !== 'test';
}

function format(level: string, mod: string): string {
  return `[${new Date().toISOString()}] [${level}] [${mod}]`;
}

export const logger = {
  info(mod: string, msg: string, ctx?: LogContext): void {
    if (!shouldLog()) return;
    if (ctx) console.log(format('INFO', mod), msg, ctx);
    else console.log(format('INFO', mod), msg);
  },
  warn(mod: string, msg: string, ctx?: LogContext): void {
    if (!shouldLog()) return;
    if (ctx) console.warn(format('WARN', mod), msg, ctx);
    else console.warn(format('WARN', mod), msg);
  },
  error(mod: string, msg: string, err?: unknown, ctx?: LogContext): void {
    console.error(format('ERROR', mod), msg, { ...ctx, err });
  }
};
