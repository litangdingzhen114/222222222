import type { DepStatus, Job } from './types.js';

export interface DagJobNode {
  id: number;
  dependsOn: number[];
}

/**
 * Returns true if setting `targetId`'s dependencies to `nextDependsOn` would introduce
 * a direct self-loop or indirect directed cycle in the task dependency graph.
 */
export function wouldCreateCycle(
  jobs: readonly DagJobNode[],
  targetId: number,
  nextDependsOn: readonly number[],
): boolean {
  const uniqueDeps = [...new Set(nextDependsOn)];
  if (uniqueDeps.includes(targetId)) return true;

  const adj = new Map<number, number[]>();
  for (const job of jobs) {
    adj.set(job.id, job.id === targetId ? uniqueDeps : [...(job.dependsOn || [])]);
  }
  if (!adj.has(targetId)) {
    adj.set(targetId, uniqueDeps);
  }

  // DFS starting from targetId following dependency edges: if we reach targetId again, cycle!
  const visited = new Set<number>();
  const stack = [...uniqueDeps];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === targetId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const nexts = adj.get(current);
    if (nexts) {
      for (const n of nexts) {
        if (!visited.has(n)) stack.push(n);
      }
    }
  }
  return false;
}

/**
 * Computes human-readable dependency status and unresolved blockers (lane < 3) for a job.
 */
export function computeDepStatus(
  jobs: ReadonlyArray<{ id: number; title: string; lane: number; dependsOn: number[] }>,
  jobId: number,
): { depStatus: DepStatus[]; blockedBy: number[] } {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const job = byId.get(jobId);
  const deps = job?.dependsOn ?? [];
  const depStatus: DepStatus[] = deps.map((depId) => {
    const dep = byId.get(depId);
    return {
      id: depId,
      title: dep?.title ?? `#${depId}`,
      lane: dep?.lane ?? -1,
      satisfied: dep ? dep.lane >= 3 : true,
    };
  });
  const blockedBy = depStatus.filter((d) => !d.satisfied).map((d) => d.id);
  return { depStatus, blockedBy };
}

/**
 * Computes longest-path topological depth for deterministic DAG layering.
 * Root jobs (no dependencies) have depth 0; a job with deps has max(depDepth) + 1.
 */
export function computeTopologicalDepths(jobs: readonly DagJobNode[]): Map<number, number> {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const memo = new Map<number, number>();
  const visiting = new Set<number>();

  const depthOf = (id: number): number => {
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    if (visiting.has(id)) return 0; // safety guard against malformed cyclic data
    visiting.add(id);
    const node = byId.get(id);
    let maxParent = -1;
    if (node) {
      for (const depId of node.dependsOn || []) {
        if (byId.has(depId)) {
          maxParent = Math.max(maxParent, depthOf(depId));
        }
      }
    }
    visiting.delete(id);
    const depth = maxParent + 1;
    memo.set(id, depth);
    return depth;
  };

  for (const j of jobs) {
    depthOf(j.id);
  }
  return memo;
}

// Manual retries can include failed jobs. Automatic batches require an idle, unqueued job.
export function canAutoSchedule(job: Pick<Job, 'status' | 'lane' | 'queued'>): boolean {
  return job.lane === 0 && !job.queued && !['queued','failed','cancelled','error'].includes(job.status);
}
