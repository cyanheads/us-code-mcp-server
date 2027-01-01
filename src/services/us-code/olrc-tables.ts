/**
 * @fileoverview Optional OLRC tables checked by the index updater. Neither is part of the XML.
 * @module services/us-code/olrc-tables
 */
import { z } from '@cyanheads/mcp-ts-core';
import { httpErrorFromResponse, withRetry } from '@cyanheads/mcp-ts-core/utils';
import { ClassificationSchema, readClassifications } from './classification-table.js';
import { type PopularNames, PopularNamesSchema, parsePopularNames } from './popular-names.js';
import type { PageRequest } from './release-point.js';
import type { ReleaseInfo } from './types.js';

/** A failed source stays absent. Never infer an empty table from an unsuccessful check. */
export const TablesSchema = z.object({
  releasePoint: z.string(),
  checkedAt: z.iso.datetime(),
  classification: ClassificationSchema.optional(),
  popular: PopularNamesSchema.optional(),
});

export type OlrcTables = z.infer<typeof TablesSchema>;

/** The two lookups share a deadline and cannot delay the publication of a usable index. */
export async function refreshTables(
  release: ReleaseInfo & { checkedAt: string },
  request: PageRequest,
  previousNames: PopularNames | undefined,
): Promise<OlrcTables> {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]);
  const read = (path: string) =>
    withRetry(
      async (attempt) => {
        const response = await request.fetch(new URL(path, 'https://uscode.house.gov'), {
          headers: { 'User-Agent': request.userAgent },
          signal: AbortSignal.any([attempt.signal, AbortSignal.timeout(10_000)]),
        });
        if (!response.ok) throw await httpErrorFromResponse(response, { service: 'OLRC' });
        return response.text();
      },
      { deadlineMs: 30_000, maxRetries: 2, operation: 'ReadOlrcTable', signal },
    );
  const [classification, popular] = await Promise.allSettled([
    readClassifications(release, read),
    previousNames ?? read('/popularnames/popularnames.html').then(parsePopularNames),
  ]);
  request.signal.throwIfAborted();
  return {
    releasePoint: release.releasePoint,
    checkedAt: release.checkedAt,
    ...(classification.status === 'fulfilled' && { classification: classification.value }),
    ...(popular.status === 'fulfilled' && { popular: popular.value }),
  };
}
