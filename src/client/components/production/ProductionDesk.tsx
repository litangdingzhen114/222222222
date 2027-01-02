import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Archive,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Columns2,
  Columns3,
  Film,
  Frame,
  GitFork,
  Image as ImageIcon,
  Layers3,
  ListFilter,
  ListTree,
  PenTool,
  Play,
  Plus,
  Radio,
  Search,
  Settings2,
  SlidersHorizontal,
  SquareCheck,
  Workflow,
  X,
} from 'lucide-react';
import { CATEGORIES, STAGES } from '../../../shared/constants.ts';
import type { Job } from '../../../shared/types.ts';
import { useStudioStore } from '../../store/useStudioStore.ts';
import { isBusy, jobLabel, thumbnail } from '../crew/collaboration.ts';
import { Comparison } from './Comparison.tsx';
import { Proof } from './Proof.tsx';
import { Inspector } from './Inspector.tsx';
import {
  blockers,
  bucket,
  canPreview,
  groups,
  lead,
  limit,
  preferred,
  readSelection,
  ready,
  relatedIds,
  type Point,
} from './production.ts';
import './production.css';

const icons = [Frame, ImageIcon, Layers3, Film, SquareCheck];
const cssVars = (values: Record<string, string | number>) => values as CSSProperties;
function Tile({ job }: { job: Job }) {
  const Icon = icons[job.kind];
  const src = thumbnail(job);
  return (
    <span className="pd-tile">
      {src ? <img alt="" src={src} /> : <Icon />}
      {job.artifact?.type === 'video' && <Play fill="currentColor" className="pd-play" />}
      {isBusy(job) && <i className="pd-busy" />}
    </span>
  );
}

type Picker = { job?: Job; select: (id: number) => void; close: () => void };

function Queue({ job, select, close }: Picker) {
  const { jobs, mode, comfy, autoSchedule, runPendingQueue, openModal, setActiveView } = useStudioStore();
  const [kind, filter] = useState(-1);
  const [hidden, hide] = useState<string[]>([]);
  const [dispatch, plan] = useState(false);
  const [submitting, submit] = useState(false);
  const list = jobs.filter((j) => kind === -1 || kind === j.kind);
  const todo = jobs.filter((j) => ready(jobs, j));
  const waiting = jobs.filter((j) => j.lane === 0 && blockers(jobs, j).length);
  const online = mode === 'vercel-cloud' || comfy?.online;
  const jump = (id: number) => {
    select(id);
    plan(false);
  };
  return (
    <aside className="pd-queue" aria-label="制作队列">
      <div className="pd-pair pd-queue-title">
        <h3>
          {dispatch ? '调度预检' : '制作队列'}
          <code>{dispatch ? todo.length : list.length}</code>
        </h3>
        {dispatch ? (
          <button onClick={() => plan(false)}>
            <X />
            返回
          </button>
        ) : (
          <>
            <label title="按任务类型筛选" className="pd-filter">
              <ListFilter />
              {kind < 0 ? '全部类型' : CATEGORIES[kind]}
              <ChevronDown />
              <select value={kind} aria-label="筛选任务类型" onChange={(e) => filter(Number(e.target.value))}>
                <option value={-1}>全部类型</option>
                {CATEGORIES.map((label, i) => (
                  <option key={i} value={i}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button className="pd-fold" onClick={close} aria-label="收起制作队列">
              <X />
            </button>
          </>
        )}
      </div>
      {dispatch ? (
        <div className="pd-scroll pd-plan">
          <p>
            {mode === 'local'
              ? '启动后开启自动调度。前置任务进入待审核后，后续任务也会自动入队。'
              : '提交当前可执行的任务。'}{' '}
          </p>
          {!online && <p className="pd-warn">本地 ComfyUI 未连接</p>}
          {(['就绪', '等待前置'] as const).map((name, i) => {
            const items = i ? waiting : todo;
            return (
              <section key={name}>
                <h3>
                  {name}　{items.length}
                </h3>
                {items.map((j) => (
                  <button key={j.id} onClick={() => jump(j.id)}>
                    <span>
                      #{j.id}　{j.title}
                    </span>
                    <small>{i ? '等待 #' + blockers(jobs, j).join('、#') : lead(j)}</small>
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="pd-scroll pd-list">
          {groups.map((group) => {
            const rows = list.filter((j) => bucket(j) === group);
            const closed = hidden.includes(group);
            if (!rows.length) return null;
            return (
              <div key={group} className="pd-group">
                <button
                  className="pd-group-name"
                  aria-expanded={!closed}
                  onClick={() => hide(closed ? hidden.filter((x) => x !== group) : [...hidden, group])}
                >
                  <ChevronDown />
                  <i data-group={group} />
                  {group}
                  <code>{rows.length}</code>
                </button>
                {!closed &&
                  rows.map((j) => {
                    const issue = j.status === 'failed' || j.qa?.passed === false;
                    const label = jobLabel(j);
                    return (
                      <button
                        className="pd-row"
                        key={j.id}
                        aria-pressed={job?.id === j.id}
                        onClick={() => select(j.id)}
                        title={j.title + ' · ' + label}
                      >
                        <Tile job={j} />
                        <span>
                          <b>{j.title}</b>
                          <small>
                            {lead(j)}
                            {j.lane === 0 || isBusy(j) ? ' · ' + label : ''}
                          </small>
                        </span>
                        {issue ? <CircleAlert className="pd-warn" /> : <code>#{j.id}</code>}
                      </button>
                    );
                  })}
              </div>
            );
          })}
          {!list.length && (
            <button className="pd-text" onClick={() => filter(-1)}>
              无匹配任务，查看全部
            </button>
          )}
        </div>
      )}
      <div className="pd-qfoot">
        {dispatch ? (
          <>
            <button onClick={() => plan(false)}>取消</button>
            {online ? (
              <button
                className="pd-primary"
                disabled={!todo.length || submitting}
                onClick={async () => {
                  submit(true);
                  try {
                    await runPendingQueue();
                    plan(false);
                  } finally {
                    submit(false);
                  }
                }}
              >
                {mode === 'local' ? '开启自动调度' : '批量提交'}
              </button>
            ) : (
              <button className="pd-primary" onClick={() => openModal('settings')}>
                连接引擎
              </button>
            )}
          </>
        ) : (
          <>
            <button onClick={() => plan(true)} title="查看就绪任务与等待前置的任务">
              <ListTree />
              调度预检 <code>{todo.length}</code>
            </button>
            <button onClick={() => setActiveView('kanban')} title="打开原任务看板">
              <Columns3 />
              看板
            </button>
          </>
        )}
      </div>
      {dispatch && autoSchedule && (
        <button className="pd-text" onClick={() => openModal('settings')}>
          已开启自动调度
        </button>
      )}
    </aside>
  );
}

function ProjectHeader() {
  const { mode, comfy, openModal, artwork, setActiveView, jobs } = useStudioStore();
  const running = jobs.filter(isBusy).length;
  const online = mode !== 'local' || comfy?.online;
  return (
    <header className="pd-header">
      <button className="pd-brand" onClick={() => openModal('artwork')} title="作品档案与画芯">
        <img src={artwork.previewUrl} alt="" />
        <span>
          <b>麦秆画创作工坊</b>
          <small>
            {artwork.title}
            <ChevronDown />
          </small>
        </span>
      </button>
      <nav aria-label="工作区">
        <button aria-current="page" onClick={() => setActiveView('board')}>
          <Layers3 />
          制作台
        </button>
        <button onClick={() => setActiveView('crew', false)}>
          <Radio />
          协作现场{running > 0 && <code>{running}</code>}
        </button>
        <button onClick={() => setActiveView('crew', true, true)}>
          <PenTool />
          矢量共绘
        </button>
        <button onClick={() => setActiveView('dag')}>
          <Workflow />
          流程编排
        </button>
      </nav>
      <div className="pd-utilities">
        <button
          onClick={() => openModal('settings')}
          className="pd-engine"
          title="引擎与编排设置"
          aria-label="引擎与编排设置"
        >
          <i data-on={!!online} />
          <span>{mode === 'local' ? 'ComfyUI ' + (online ? '在线' : '离线') : '云端渲染'}</span>
          <Settings2 />
        </button>
        <button aria-label="搜索任务" title="搜索任务 ⌘K" onClick={() => openModal('search')}>
          <Search />
        </button>
        <button aria-label="作品档案与导出" title="作品档案与导出" onClick={() => openModal('artwork')}>
          <Archive />
        </button>
        <button className="pd-primary" aria-label="新建任务" onClick={() => openModal('new-job')}>
          <Plus />
          <span>新建任务</span>
        </button>
      </div>
    </header>
  );
}

function ContactSheet({ job, select, panes }: Pick<Picker, 'job' | 'select'> & { panes: Job[] }) {
  const jobs = useStudioStore((s) => s.jobs);
  const setView = useStudioStore((s) => s.setActiveView);
  const ref = useRef<HTMLDivElement>(null);
  const entries = jobs.filter(canPreview);
  useEffect(() => {
    const el = ref.current;
    const chosen = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !chosen) return;
    const a = el.getBoundingClientRect(),
      b = chosen.getBoundingClientRect();
    if (b.right > a.right || b.left < a.left) el.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  }, [job?.id, entries.length]);
  if (!entries.length)
    return (
      <button className="pd-empty-strip" onClick={() => setView('dag')}>
        <GitFork />
        查看制作任务依赖
      </button>
    );
  return (
    <div className="pd-film">
      <div className="pd-strip" ref={ref} aria-label="工作文件">
        {entries.map((j) => (
          <button
            key={j.id}
            onClick={() => select(j.id)}
            data-included={panes.includes(j)}
            title={j.title}
            aria-pressed={job?.id === j.id}
          >
            <Tile job={j} />
            <span>
              {j.lane === 4 && <CheckCheck />}
              {j.title}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

type WorkspaceProps = {
  job: Job;
  select: (id: number) => void;
  reveal: () => void;
  panes: Job[];
  arrange: (id: number, ids: number[]) => void;
};
function Workspace({ job, select, reveal, panes, arrange }: WorkspaceProps) {
  const { jobs, artwork, openJobDetail, openModal } = useStudioStore();
  const revision = job.id + '-' + job.runCount;
  const [tool, setTool] = useState<{
    revision: string;
    mode: 'mark' | 'compare' | 'revision';
    pin?: Point;
  }>();
  const current = tool?.revision === revision ? tool : undefined;
  const comparing = current?.mode === 'compare';
  const revising = current?.mode === 'revision' && !!job.previousProof;
  const marking = current?.mode === 'mark' && job.lane === 3;
  const pin = marking ? current?.pin : undefined;
  const compare = (on: boolean) => setTool(on ? { revision, mode: 'compare' } : undefined);
  const revise = (on: boolean) => setTool(on ? { revision, mode: 'revision' } : undefined);
  const setMarking = (on: boolean) => setTool(on ? { revision, mode: 'mark' } : undefined);
  const mark = (point?: Point) => setTool({ revision, mode: 'mark', pin: point });
  useEffect(() => {
    setTool(undefined);
  }, [revision, job.lane]);
  const multi = panes.length > 1;
  const showPanes = multi && !marking && !comparing && !revising;
  const remove = (id: number) => {
    const rest = panes.map((j) => j.id).filter((n) => n !== id);
    arrange(id === job.id ? rest[0] : job.id, rest);
  };
  const include = (id: number) => {
    if (!multi || panes.length >= 4 || panes.some((j) => j.id === id)) select(id);
    else arrange(id, [...panes.map((j) => j.id), id]);
  };
  const toReview = jobs.filter((j) => j.lane === 3);
  const pos = toReview.indexOf(job);
  const cycle = (i: number) => {
    if (toReview.length) select(toReview[pos < 0 ? 0 : (pos + i + toReview.length) % toReview.length].id);
  };
  const common = { job, artwork, comparing, compare, revising, revise, marking, pin, mark };
  return (
    <>
      <main className="pd-main">
        <div className="pd-heading">
          <button className="pd-fold" title="制作队列" aria-label="展开制作队列" onClick={reveal}>
            <ListTree />
          </button>
          <h2>{job.title}</h2>
          <code>#{job.id}</code>
          <span data-lane={job.lane}>{job.lane === 0 ? jobLabel(job) : STAGES[job.lane]}</span>
          <button
            onClick={() => openJobDetail(job.id)}
            className="pd-settings"
            title="任务参数与工作流"
            aria-label="任务参数"
          >
            <SlidersHorizontal />
          </button>
          {!marking && jobs.length > 1 && (
            <button
              className="pd-side-toggle"
              aria-pressed={showPanes}
              aria-label={showPanes ? '退出并排' : '并排查看'}
              title={showPanes ? '只看当前文件' : '并排查看相关任务'}
              onClick={() => {
                compare(false);
                if (showPanes) arrange(job.id, []);
                else if (!multi) arrange(job.id, relatedIds(jobs, job));
              }}
            >
              <Columns2 />
              <span>{showPanes ? '退出并排' : '并排查看'}</span>
            </button>
          )}
          <div className="pd-review-nav">
            <button
              disabled={pos < 0 || toReview.length < 2}
              aria-label="上一件待审核"
              onClick={() => cycle(-1)}
            >
              <ChevronLeft />
            </button>
            <button onClick={() => openModal('review')} title="打开审核队列">
              {pos >= 0 ? `${pos + 1} / ${toReview.length}` : '审核 ' + toReview.length}
            </button>
            <button
              disabled={!toReview.length || (toReview.length === 1 && pos >= 0)}
              aria-label="下一件待审核"
              onClick={() => cycle(1)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
        {showPanes ? (
          <Comparison focus={job} panes={panes} artwork={artwork} select={select} remove={remove} />
        ) : (
          <Proof key={revision} {...common} />
        )}
        {!marking && <ContactSheet job={job} select={include} panes={panes} />}
      </main>
      <Inspector key={revision} {...common} select={select} setMarking={setMarking} />
    </>
  );
}

export function ProductionDesk() {
  const { jobs, artwork, openModal } = useStudioStore();
  const [{ id, panes: ids }, pick] = useState(() => readSelection(jobs, location.search));
  const [drawer, open] = useState(false);
  const [width, size] = useState(306);
  const job = jobs.find((j) => j.id === id) ?? preferred(jobs);
  const panes = ids.includes(job?.id)
    ? ids.map((n) => jobs.find((j) => j.id === n)).filter((j): j is Job => !!j)
    : [];
  const arrange = (next: number, group: number[]) => {
    const panes = group.length > 1 ? group : [];
    pick({ id: next, panes });
    open(false);
    const url = new URL(location.href);
    url.searchParams.set('job', String(next));
    if (panes.length) url.searchParams.set('peers', panes.filter((n) => n !== next).join(','));
    else url.searchParams.delete('peers');
    history.replaceState(history.state, '', url);
  };
  const select = (next: number) => {
    if (next === job?.id) {
      open(false);
      return;
    }
    arrange(
      next,
      panes.map((p) => (p.id === job?.id && !ids.includes(next) ? next : p.id)),
    );
  };
  useEffect(() => {
    if (!drawer) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') open(false);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [drawer]);
  return (
    <div className="pd" style={cssVars({ '--inspect': width + 'px' })}>
      <ProjectHeader />
      <div className="pd-grid" data-open={drawer}>
        {drawer && <button className="pd-scrim" aria-label="关闭制作队列" onClick={() => open(false)} />}
        <Queue job={job} select={select} close={() => open(false)} />
        {job ? (
          <Workspace
            key={artwork.updatedAt}
            job={job}
            panes={panes}
            arrange={arrange}
            select={select}
            reveal={() => open(true)}
          />
        ) : (
          <div className="pd-empty">
            <ImageIcon />
            <h2>还没有制作任务</h2>
            <button onClick={() => openModal('new-job')}>
              <Plus />
              新建任务
            </button>
          </div>
        )}
        <div
          role="separator"
          tabIndex={0}
          aria-label="调整详情栏宽度"
          aria-orientation="vertical"
          aria-valuenow={width}
          aria-valuemin={270}
          aria-valuemax={426}
          className="pd-resize"
          title="拖动调整，双击还原"
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) size(limit(innerWidth - e.clientX, 270, 426));
          }}
          onDoubleClick={() => size(306)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
              size(limit(width + (e.key === 'ArrowLeft' ? 12 : -12), 270, 426));
          }}
        />
      </div>
    </div>
  );
}
