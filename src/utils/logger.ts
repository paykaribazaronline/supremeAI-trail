/**
 * Lightweight structured logger safe across browser, Vite dev, and Node runtimes.
 */
const isDev =
  typeof import.meta !== 'undefined' &&
  typeof (import.meta as { env?: { DEV?: boolean } }).env?.DEV === 'boolean'
    ? Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV)
    : typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production';

export const logger = {
  debug(message: string, ...args: unknown[]): void {
    if (isDev) {
      console.debug(`[SupremeAI] ${message}`, ...args);
    }
  },
  info(message: string, ...args: unknown[]): void {
    console.info(`[SupremeAI] ${message}`, ...args);
  },
  warn(message: string, ...args: unknown[]): void {
    console.warn(`[SupremeAI] ${message}`, ...args);
  },
  error(message: string, ...args: unknown[]): void {
    console.error(`[SupremeAI] ${message}`, ...args);
  },
};
