import { useState } from 'react';
import {
  ArrowLeftRight,
  ArrowDown,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  CornerUpLeft,
  FileSliders,
  GitFork,
  Image as ImageIcon,
  MapPin,
  Play,
  Settings2,
  Square,
  X,
} from 'lucide-react';
import type { Job } from '../../../shared/types.ts';
import { CATEGORIES, STAGES } from '../../../shared/constants.ts';
import { useStudioStore } from '../../store/useStudioStore.ts';
import { isBusy, jobLabel, thumbnail } from '../crew/collaboration.ts';
import {
  blockers,
  changesSinceRun,
  coreBox,
  elapsed,
  isSample,
  lastReview,
  lead,
  parameters,
  queued,
  relations,
  reviewText,
  type Point,
} from './production.ts';

interface Props {
  job: Job;
  select: (id: number) => void;
  comparing: boolean;
  compare: (v: boolean) => void;
  revising: boolean;
  revise: (v: boolean) => void;
  marking: boolean;
  setMarking: (on: boolean) => void;
  pin?: Point;
  mark: (p?: Point) => void;
}
function LinkRow({ job, select }: { job: Job; select: (id: number) => void }) {
  const src = thumbnail(job);
  return (
    <button className="pd-link" onClick={() => select(job.id)} title={job.title}>
      {src ? <img src={src} alt="" /> : <ImageIcon />}
      <span>
        <strong>{job.title}</strong>
        <small>
          #{job.id} · {lead(job)}
        </small>
      </span>
      <small data-lane={job.lane}>{STAGES[job.lane]}</small>
      <ChevronRight />
    </button>
  );
}

export function Inspector({
  job,
  select,
  compare,
  comparing,
  revise,
  revising,
  marking,
  setMarking,
  pin,
  mark,
}: Props) {
  const {
    jobs,
    artwork,
    mode,
    comfy,
    openJobDetail,
    runJob,
    cancelJob,
    approveJob,
    rejectJob,
    openModal,
    setActiveView,
    autoSchedule,
  } = useStudioStore();
  const [section, show] = useState<'context' | 'run'>('context');
  const [message, write] = useState('');
  const [pending, wait] = useState(false);
  const [node, expand] = useState<string>();
  const { parents, children, impacted } = relations(jobs, job);
  const blocked = blockers(jobs, job);
  const changed = changesSinceRun(jobs, job, artwork);
  const q = job.qa;
  const run = job.lastRun;
  const canRun = mode !== 'local' || comfy?.online;
  const review = lastReview(job.note);
  const reason = reviewText(message, pin);
  const remaining = Math.min(120, 240 - job.note.length - '\n[审核意见] '.length) - reason.length;
  const busy = isBusy(job) || queued(job);
  const roi = coreBox(job, artwork);
  const act = async (fn: () => Promise<void>) => {
    if (pending) return;
    wait(true);
    try {
      await fn();
    } finally {
      wait(false);
    }
  };
  const config = () => openJobDetail(job.id);
  const prompt = job.note.split('[审核意见] ')[0].trim();
  if (marking && job.lane === 3)
    return (
      <aside className="pd-inspector pd-writing">
        <div className="pd-pair">
          <h3>退回给{lead(job)}</h3>
          <button aria-label="关闭返工批注" onClick={() => setMarking(false)}>
            <X />
          </button>
        </div>
        <p>
          {job.title} · #{job.id}
        </p>
        {job.artifact?.type === 'image' && (
          <div className="pd-position">
            <MapPin />
            {pin ? (
              <>
                <code>
                  X {Math.round(pin.x * 100)}%　Y {Math.round(pin.y * 100)}%
                </code>
                <button onClick={() => mark(undefined)}>移除标记</button>
              </>
            ) : (
              '可在图上点选需要修改的位置'
            )}
          </div>
        )}
        <textarea
          aria-label="返工意见"
          rows={4}
          placeholder="填写具体修改意见…"
          value={message}
          maxLength={120}
          onChange={(e) => write(e.target.value)}
        />
        <small className={remaining < 0 ? 'pd-warn' : ''}>
          {remaining < 0
            ? '超出任务备注容量 ' + -remaining + ' 字，请缩短意见或编辑任务备注'
            : '还可填写 ' + remaining + ' 字'}
        </small>
        {!!children.length && (
          <p>退回后有 {children.length} 项直接后续任务需要复核。已生成的文件不会自动更新。</p>
        )}
        {autoSchedule && <p className="pd-warn">自动调度已开启，退回的任务可能再次进入队列。</p>}
        <div className="pd-actions">
          <button onClick={() => setMarking(false)}>取消</button>
          <button
            className="pd-primary"
            disabled={pending || !message.trim() || remaining < 0}
            onClick={() => void act(() => rejectJob(job.id, reason, false))}
          >
            确认退回
          </button>
        </div>
      </aside>
    );

  return (
    <aside className="pd-inspector">
      <div className="pd-tabs">
        <button aria-pressed={section === 'context'} onClick={() => show('context')}>
          任务详情
        </button>
        <button aria-pressed={section === 'run'} onClick={() => show('run')}>
          执行记录 {run?.trace.length ? <code>{run.trace.length}</code> : null}
        </button>
        <button className="pd-param" title="编辑参数与工作流" aria-label="编辑参数与工作流" onClick={config}>
          <Settings2 />
        </button>
      </div>
      <div className="pd-scroll">
        {isSample(job) && (
          <p className="pd-warning">
            内置样例 ·{' '}
            {job.artifact?.filename.startsWith('sample-') ? '质检和执行记录为示例数据' : '视频使用预制样片'}
          </p>
        )}
        {job.error && (
          <p className="pd-warning">
            <CircleAlert />
            {job.error}
          </p>
        )}
        {!!changed.length && (
          <p className="pd-warning">
            <CircleAlert />
            {changed.join(' · ')}，请复核当前版本。
          </p>
        )}
        {busy && (
          <div className="pd-now">
            <span className="pd-busy" />
            {mode === 'local' ? job.nodeLabel || jobLabel(job) : '等待云端返回渲染结果'}
          </div>
        )}
        {section === 'context' ? (
          <>
            <section>
              <div className="pd-pair">
                <h3>{lead(job)}</h3>
                <span>{CATEGORIES[job.kind]}</span>
              </div>
              <p>{parameters(job).filter(Boolean).join(' · ')}</p>
              {prompt && <p className="pd-note">{prompt}</p>}
              {review && <p className="pd-warning">上次意见　{review.message}</p>}
              {job.previousProof && job.artifact?.type === 'image' && (
                <button
                  className="pd-text pd-revisions"
                  aria-pressed={revising}
                  onClick={() => revise(!revising)}
                >
                  <ArrowLeftRight />
                  {revising ? '结束版本比对' : '对比上一版'}{' '}
                  <code>
                    v{job.previousProof.runCount} / v{job.runCount}
                  </code>
                </button>
              )}
            </section>
            {q && job.artifact && (
              <section>
                <div className="pd-pair">
                  <h3>{job.lane < 2 ? '上一版质检' : '画芯质检'}</h3>
                  <span className={q.passed ? 'pd-ok' : 'pd-warn'}>
                    {q.passed ? <CheckCircle2 /> : <CircleAlert />}
                    {q.passed ? '通过' : '需复核'}
                  </span>
                </div>
                <div className="pd-metrics" aria-label="画芯质检报告">
                  <div title="1 − 平均绝对误差 / 255">
                    <b>{q.fidelityScore}%</b>
                    <small>画芯保真</small>
                  </div>
                  <div>
                    <b>{q.colorShift}</b>
                    <small>色偏</small>
                  </div>
                  <div>
                    <b>
                      {q.psnr}
                      <i> dB</i>
                    </b>
                    <small>PSNR</small>
                  </div>
                </div>
                {roi && job.coreRoi ? (
                  <button className="pd-sample" onClick={() => compare(!comparing)}>
                    <span>
                      <img alt="原作" src={artwork.previewUrl} />
                    </span>
                    <ArrowRight />
                    <span>
                      <img
                        alt="成品画芯"
                        src={job.artifact.url}
                        style={{
                          left: (-100 * roi.x) / roi.w + '%',
                          top: (-100 * roi.y) / roi.h + '%',
                          width: 100 / roi.w + '%',
                          height: 100 / roi.h + '%',
                        }}
                      />
                    </span>
                    <div>
                      {comparing ? '返回成品' : '比对画芯'}
                      <small>
                        {job.coreRoi.width} × {job.coreRoi.height}
                      </small>
                    </div>
                    <ChevronRight />
                  </button>
                ) : (
                  <p>
                    {job.kind === 3 ? '首镜参考图' : job.kind === 4 ? '被检素材' : '检测图'}　{q.dimensions}
                  </p>
                )}
              </section>
            )}
            <section>
              <div className="pd-pair">
                <h3>任务依赖</h3>
                <button onClick={() => setActiveView('dag')}>
                  <GitFork />
                  流程编排
                </button>
              </div>
              <div className="pd-links">
                {parents.map((p) => (
                  <LinkRow key={p.id} job={p} select={select} />
                ))}
                {!parents.length && (
                  <button className="pd-link" onClick={() => openModal('artwork')}>
                    <img src={artwork.previewUrl} alt="" />
                    <span>
                      <strong>{artwork.title}</strong>
                      <small>原作画芯</small>
                    </span>
                    <ChevronRight />
                  </button>
                )}
                <div className="pd-flow">
                  <ArrowDown />{' '}
                  <span>
                    #{job.id}　{job.title}
                  </span>
                </div>
                {children.map((p) => (
                  <LinkRow key={p.id} job={p} select={select} />
                ))}
                {!children.length && <small>无后续依赖</small>}
                {impacted.size > children.length && <small>含间接依赖共 {impacted.size} 项后续任务</small>}
              </div>
            </section>
          </>
        ) : (
          <>
            {run ? (
              <section>
                <div className="pd-pair">
                  <h3>{isSample(job) ? '样例记录' : '最近一次执行'}</h3>
                  <code>{elapsed(run.elapsedMs)}</code>
                </div>
                <p>{run.workflowName}</p>
                <p className="pd-note">
                  {run.finishedAt && new Date(run.finishedAt).toLocaleString('zh-CN')} · {run.nodeCount}{' '}
                  个节点
                </p>
                <div className="pd-trace">
                  {run.trace.map((step, i) => {
                    const key = i + '-' + step.nodeId;
                    const duration = step.durationMs;
                    return (
                      <button
                        key={key}
                        aria-expanded={node === key}
                        onClick={() => expand(node === key ? undefined : key)}
                      >
                        <span>
                          <code>{String(i + 1).padStart(2, '0')}</code>
                          <b>{step.label.split(' · ').at(-1)}</b>
                          <code>{step.cached ? '缓存' : elapsed(duration)}</code>
                        </span>
                        {duration > 0 && (
                          <div
                            style={{
                              width: Math.min(100, (100 * duration) / Math.max(1, run.elapsedMs)) + '%',
                            }}
                          />
                        )}
                        {node === key && (
                          <small>
                            #{step.nodeId}　{step.classType}
                            <br />
                            {step.label}
                          </small>
                        )}
                      </button>
                    );
                  })}
                </div>
                {!run.trace.length && <p>本次执行未返回节点明细。</p>}
              </section>
            ) : (
              <section>
                <h3>尚无执行记录</h3>
                <p>完成制作后会显示引擎返回的节点记录。</p>
              </section>
            )}
            <section>
              <button className="pd-text" onClick={config}>
                <FileSliders />
                查看参数与节点图
                <ChevronRight />
              </button>
            </section>
          </>
        )}
      </div>
      <div className="pd-actions">
        {busy ? (
          <button disabled={pending} onClick={() => void act(() => cancelJob(job.id))}>
            <Square />
            取消任务
          </button>
        ) : job.lane === 3 && job.artifact ? (
          <>
            <button onClick={() => setMarking(true)}>
              <CornerUpLeft />
              退回修改
            </button>
            <button
              className="pd-primary"
              disabled={pending}
              onClick={() => void act(() => approveJob(job.id))}
            >
              <Check />
              采用此版
            </button>
          </>
        ) : job.lane === 4 ? (
          <>
            <button onClick={config}>任务参数</button>
            <button className="pd-primary" onClick={() => openModal('artwork')}>
              交付与导出
            </button>
          </>
        ) : (
          <>
            <button onClick={config}>调整参数</button>
            {blocked.length ? (
              <button className="pd-primary" onClick={() => select(blocked[0])}>
                前置 #{blocked[0]}
                <ChevronRight />
              </button>
            ) : canRun ? (
              <button
                className="pd-primary"
                disabled={pending}
                onClick={() => void act(() => runJob(job.id))}
              >
                <Play />
                开始制作
              </button>
            ) : (
              <button className="pd-primary" onClick={() => openModal('settings')}>
                连接引擎
              </button>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
