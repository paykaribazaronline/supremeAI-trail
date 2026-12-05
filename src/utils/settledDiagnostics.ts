import { logger } from './logger';

/**
 * Logs any rejected entries from a Promise.allSettled batch without throwing.
 */
export function logSettledRejections(
  context: string,
  settled: readonly PromiseSettledResult<unknown>[],
  labels?: readonly string[]
): number {
  let rejectedCount = 0;
  settled.forEach((result, idx) => {
    if (result.status === 'rejected') {
      rejectedCount += 1;
      const label = labels?.[idx] ? ` [${labels[idx]}]` : ` [#${idx}]`;
      logger.debug(`${context}${label} failed`, result.reason);
    }
  });
  return rejectedCount;
}
