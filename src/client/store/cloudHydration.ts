import type { ArtworkState, Job, JobLane } from '../../shared/types.ts';

/**
 * Hydrates cached IndexedDB cloud jobs against fresh server defaults:
 * - Resets interrupted in-flight jobs (lane 1/2 or queued) back to idle
 * - Backfills verified sample `coreRoi` and timestamps for unmodified built-in
 *   `/assets/samples/*` entries saved by older client versions, while preserving
 *   invalidation if the user already replaced the default artwork.
 */
export function hydrateCloudJobs(
  cachedJobs: readonly Job[],
  remoteJobs: readonly Job[],
  artwork: ArtworkState,
): Job[] {
  const remoteById = new Map(remoteJobs.map((j) => [j.id, j]));
  const artTime = Date.parse(artwork.updatedAt);
  const sampleTimestamp = artwork.custom
    ? new Date(Number.isFinite(artTime) ? Math.max(0, artTime - 1000) : 0).toISOString()
    : artwork.updatedAt;

  return cachedJobs.map((raw) => {
    const base: Job =
      raw.lane === 1 || raw.lane === 2 || raw.status === 'queued'
        ? {
            ...raw,
            queued: false,
            lane: 0 as JobLane,
            progress: 0,
            status: 'idle',
            nodeLabel: '等待重新执行',
          }
        : raw;

    const remote = remoteById.get(base.id);
    if (
      !remote ||
      !base.artifact?.url?.startsWith('/assets/samples/') ||
      base.artifact.url !== remote.artifact?.url
    ) {
      return base;
    }

    const coreRoi = base.coreRoi ?? remote.coreRoi ?? null;
    const qa = base.qa && !base.qa.checkedAt ? { ...base.qa, checkedAt: sampleTimestamp } : base.qa;
    const lastRun =
      base.lastRun && !base.lastRun.finishedAt ? { ...base.lastRun, finishedAt: sampleTimestamp } : base.lastRun;

    if (coreRoi === base.coreRoi && qa === base.qa && lastRun === base.lastRun) {
      return base;
    }
    return { ...base, coreRoi, qa, lastRun };
  });
}
