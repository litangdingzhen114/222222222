export type JobKind = 0 | 1 | 2 | 3 | 4;
export type JobLane = 0 | 1 | 2 | 3 | 4;
export type JobStatus =
  | 'idle'
  | 'queued'
  | 'running'
  | 'verifying'
  | 'awaiting_review'
  | 'approved'
  | 'modified_needs_review'
  | 'rework'
  | 'cancelled'
  | 'failed';
export type RoomIndex = 0 | 1 | 2;
export type FrameStyleId = 'walnut' | 'gold' | 'ebony' | 'none';
export type MainPresetId = 'studio' | 'macro' | 'clean';
export type StudioRuntimeMode = 'local' | 'vercel-cloud';

export interface CoreRoi {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface JobArtifact {
  type: 'image' | 'video' | 'storyboard';
  filename: string;
  url: string;
  path?: string;
  posterUrl?: string;
  posterPath?: string;
  verifyPlatePath?: string;
  sampleVideoUrl?: string;
  shots?: string[];
  width?: number;
  height?: number;
  duration?: number;
  room?: RoomIndex;
  roomName?: string;
  size?: number;
  preset?: MainPresetId;
  frameStyle?: FrameStyleId;
  callout?: string;
}

export interface QaReport {
  passed: boolean;
  fidelityScore: number;
  meanAbsError: number;
  psnr: number;
  colorShift: number;
  dimensions: string;
  summary: string;
  checkedAt?: string;
}

export interface WorkflowNodeTrace {
  nodeId: string;
  classType: string;
  label: string;
  cached?: boolean;
  startedAt?: number;
  finishedAt?: number;
  durationMs: number;
}

export interface ComfyGraphNode {
  class_type: string;
  inputs: Record<string, unknown>;
}

export type ComfyWorkflowGraph = Record<string, ComfyGraphNode>;

export interface WorkflowRun {
  promptId: string;
  workflowName: string;
  elapsedMs: number;
  nodeCount: number;
  trace: WorkflowNodeTrace[];
  graph?: ComfyWorkflowGraph;
  nodeLabels?: Record<string, string>;
  finishedAt?: string;
}

export interface DepStatus {
  id: number;
  title: string;
  lane: number;
  satisfied: boolean;
}

export interface Job {
  id: number;
  title: string;
  kind: JobKind;
  lane: JobLane;
  room: RoomIndex;
  size: number;
  duration: number;
  callout: string;
  frameStyle: FrameStyleId;
  preset: MainPresetId;
  note: string;
  dependsOn: number[];
  depStatus?: DepStatus[];
  blockedBy?: number[];
  queued?: boolean;
  /** Execution progress percentage in the range 0..100 */
  progress: number;
  status: JobStatus | string;
  nodeLabel?: string;
  error?: string | null;
  artifact?: JobArtifact | null;
  previousProof?: { url:string; runCount:number } | null;
  coreRoi?: CoreRoi | null;
  qa?: QaReport | null;
  lastRun?: WorkflowRun | null;
  runCount: number;
  approvedAt?: string | null;
  updatedAt?: string;
}

export interface ArtworkState {
  custom: boolean;
  title: string;
  filename: string;
  width?: number;
  height?: number;
  previewUrl: string;
  dataUrl?: string | null;
  updatedAt: string;
}

export interface ComfyHealth {
  online: boolean;
  cloudEngine?: boolean;
  url: string;
  version?: string;
  pythonVersion?: string;
  ramTotalGb?: number | null;
  ramFreeGb?: number | null;
  device?: string;
  queueRunning?: number;
  queuePending?: number;
  error?: string;
}

export interface StudioStateResponse {
  mode: StudioRuntimeMode;
  version: number;
  autoSchedule: boolean;
  concurrency?: number;
  artwork: ArtworkState;
  jobs: Job[];
  runningCount?: number;
  queuedIds?: number[];
  comfy: ComfyHealth | null;
  updatedAt: string;
}

export interface CloudRenderResult {
  engine: string;
  artifact: JobArtifact;
  qa: QaReport;
  coreRoi: CoreRoi | null;
  lastRun: WorkflowRun;
}

export interface StudioEvent {
  type:
    | 'connected'
    | 'comfy.status'
    | 'orchestrator.mode'
    | 'artwork.updated'
    | 'job.progress'
    | 'job.updated'
    | 'job.created'
    | 'state.sync';
  timestamp?: number;
  comfy?: ComfyHealth;
  autoSchedule?: boolean;
  artwork?: ArtworkState;
  job?: Job;
  jobs?: Job[];
  id?: number;
  lane?: JobLane;
  progress?: number;
  nodeLabel?: string;
}
