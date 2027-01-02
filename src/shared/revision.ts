import type { Job, JobArtifact } from './types.js';

// Local images use immutable artifact URLs, cloud images are already data URLs.
// Keep just one reference and never copy the previous job or its workflow.
export function previousProof(job: Job, output: JobArtifact): Job['previousProof'] {
  const before = job.artifact;
  if (
    before?.type !== 'image' ||
    output.type !== 'image' ||
    !before.width ||
    !before.height ||
    before.width !== output.width ||
    before.height !== output.height ||
    before.url.startsWith('/assets/samples/') ||
    before.url.startsWith('/api/artwork/')
  )
    return null;
  return { url: before.url, runCount: job.runCount };
}
