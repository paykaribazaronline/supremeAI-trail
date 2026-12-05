import { logger } from './logger';

/**
 * বাংলা মন্তব্য: Promise.allSettled-এর rejected ফলাফলগুলো নীরবে হারিয়ে না গিয়ে লগ করে।
 */
export function logSettledRejections(
  scope: string,
  results: ReadonlyArray<PromiseSettledResult<unknown>>,
  labels?: ReadonlyArray<string>
): number {
  let rejectedCount = 0;
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      rejectedCount += 1;
      const label = labels?.[index] ?? `#${index}`;
      const reason =
        result.reason instanceof Error ? result.reason.message : String(result.reason ?? 'unknown');
      logger.debug(`[${scope}] settled rejection (${label}): ${reason}`);
    }
  });
  return rejectedCount;
}
