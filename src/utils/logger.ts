/**
 * বাংলা মন্তব্য: হালকা স্ট্রাকচার্ড লগার — প্রোডাকশনে debug লগ নীরব রাখে।
 */
const isDebugEnabled = (): boolean => {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env?.DEV) return true;
  } catch {
    // Ignore
  }
  return typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production';
};

export const logger = {
  debug(...args: unknown[]): void {
    if (isDebugEnabled()) {
      console.debug('[SupremeAI]', ...args);
    }
  },
  info(...args: unknown[]): void {
    console.info('[SupremeAI]', ...args);
  },
  warn(...args: unknown[]): void {
    console.warn('[SupremeAI]', ...args);
  },
  error(...args: unknown[]): void {
    console.error('[SupremeAI]', ...args);
  },
};
