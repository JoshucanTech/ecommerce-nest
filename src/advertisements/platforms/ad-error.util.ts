import type { Logger } from '@nestjs/common';

export function logPlatformError(
  logger: Logger,
  context: string,
  error: unknown,
): void {
  if (error instanceof Error) {
    logger.error(`${context}: ${error.message}`, error.stack);
    return;
  }

  logger.error(`${context}: ${String(error)}`);
}
