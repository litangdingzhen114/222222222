import {
  CheckSquare,
  Cpu,
  ExternalLink,
  FolderKanban,
  GitBranch,
  Image as ImageIcon,
  LayoutGrid,
  Menu,
  Monitor,
  MoreHorizontal,
  PenTool,
  Play,
  Plus,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Target,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { canAutoSchedule } from '../../../shared/dag.ts';
import { MEMBERS, workerIndexForJob } from '../../../shared/constants.ts';
import type { ArtworkState, ComfyHealth, Job, StudioRuntimeMode } from '../../../shared/types.ts';
import type { ModalId, WorkspaceView } from '../../store/useStudioStore.ts';
import { AgentBot } from '../icons/AgentBot.tsx';

export interface AppShellProps {
  mode: StudioRuntimeMode;
  artwork: ArtworkState;
  jobs: Job[];
  comfy: ComfyHealth | null;
  autoSchedule: boolean;
  activeView: WorkspaceView;
  crewPaint: boolean;
  sidebarOpen: boolean;
  onChangeView: (view: WorkspaceView, demo?: boolean, paint?: boolean) => void;
  onToggleSidebar: (open: boolean) => void;
  onOpenModal: (modal: ModalId) => void;
  onRunPending: () => void;
  onSelectJob: (id: number) => void;
  children: ReactNode;
}

export function AppShell({
  mode,
  artwork,
  jobs,
  comfy,
  autoSchedule,
  activeView,
  crewPaint,
  sidebarOpen,
  onChangeView,
  onToggleSidebar,
  onOpenModal,
  onRunPending,
  onSelectJob,
  children,
}: AppShellProps) {
  if (activeView === 'board') return <>{children}</>;
  const reviewCount = jobs.filter((j) => j.lane === 3).length;
  const approvedCount = jobs.filter((j) => j.lane === 4).length;
  const workingCount = jobs.filter((j) => j.lane === 1 || j.lane === 2).length;
  const readyCount = jobs.filter((j) => canAutoSchedule(j) && (j.blockedBy?.length ?? 0) === 0).length;

  const blocked = jobs.filter(j=>j.lane===0&&j.blockedBy?.length);
  const engineOnline = mode === 'vercel-cloud' ? true : Boolean(comfy?.online);
  const engineLabel =
    mode === 'vercel-cloud'
      ? comfy?.online
        ? '远程 ComfyUI 在线'
        : 'Vercel 云端渲染引擎'
      : comfy?.online
        ? `ComfyUI ${comfy.version || 'v0.50'} 在线`
        : '本地 ComfyUI 未启动';

  const sidebarContent = (
    <div className="flex h-full flex-col gap-5 overflow-y-auto px-4 py-4">
      {/* Locked Artwork mini card */}
      <button
        type="button"
        onClick={() => {
          onToggleSidebar(false);
          onOpenModal('artwork');
        }}
        className="group flex items-center gap-3 rounded-2xl border border-[#2d2d31] bg-[#1e1e21] p-2.5 text-left transition hover:border-[#52525b]"
      >
        <div
          className="straw-sprite-painting h-12 w-12 shrink-0 rounded-xl border border-[#d6bc90]/60"
          style={
            artwork.custom
              ? { backgroundImage: `url("${artwork.previewUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
              : undefined
          }
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs text-[#82d1af]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>锁定原作画芯</span>
          </div>
          <div className="truncate text-sm font-semibold text-white">{artwork.title}</div>
          <div className="truncate text-[11px] text-[#8d8d95]">点击更换或导出交付包</div>
        </div>
      </button>

      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9a9aa2]">
          <Target className="h-3.5 w-3.5" />制作进度
          <span className="ml-auto font-mono font-normal">{approvedCount} / {jobs.length} 已采用</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-xs text-zinc-300">
          <button onClick={() => {onToggleSidebar(false);onChangeView('kanban');}}
            className="rounded border border-white/10 px-2 py-2 text-left hover:bg-white/5">看板　{jobs.length}</button>
          <button onClick={() => {onToggleSidebar(false);onOpenModal('review');}}
            className="rounded border border-white/10 px-2 py-2 text-left hover:bg-white/5">待审　{reviewCount}</button>
        </div>
        {blocked.map(j=><button type="button" key={j.id} className="block w-full truncate text-left text-xs text-amber-200/80 hover:underline"
          onClick={()=>{onToggleSidebar(false);onSelectJob(j.id);}}>
          #{j.id}　等待 #{j.blockedBy?.join('、#')}
        </button>)}
      </div>

      {/* 7 Agent team roster with live working status */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-[#9a9aa2]">
          <span className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-[#66b8ff]" />
            <span>协作成员 ({MEMBERS.length})</span>
          </span>
          <span className="font-normal text-[#82d1af]">{workingCount} 工作中</span>
        </div>

        <div className="space-y-1.5">
          {MEMBERS.map((member) => {
            const activeJob = jobs.find(
              (j) => (j.lane === 1 || j.lane === 2) && workerIndexForJob(j) === member.index,
            );
            const assigned = jobs.filter((j) => workerIndexForJob(j) === member.index);
            const assignedCount = assigned.length;
            const linkedJob = activeJob ?? assigned[0];
            return (
              <button
                key={member.index}
                type="button"
                onClick={() => {
                  onToggleSidebar(false);
                  if (linkedJob) onSelectJob(linkedJob.id);
                  else onChangeView('crew',false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition ${
                  activeJob
                    ? 'bg-[#1c2b24] ring-1 ring-[#82d1af]/35 hover:bg-[#21352b]'
                    : 'hover:bg-white/[0.04]'
                }`}
              >
                <AgentBot botId={member.botId} size={20} tileSize={34} active={Boolean(activeJob)} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-medium text-[#f0f0f2]">{member.name}</span>
                    {assignedCount > 0 && (
                      <span className="ml-auto font-mono text-[10px] text-[#7a7a82]">{assignedCount}</span>
                    )}
                  </div>
                  <div
                    className={`truncate text-[11px] ${
                      activeJob ? 'text-[#82d1af]' : 'text-[#8a8a92]'
                    }`}
                  >
                    {activeJob ? `执行 #${activeJob.id} ${activeJob.title}` : member.role}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Reference link & footer stats */}
      <div className="mt-auto border-t border-[#26262a] pt-3">
        <a
          href="/reference.html"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between rounded-xl border border-[#2d2d31] bg-[#161618] px-3 py-2 text-xs text-[#b4b4bc] transition hover:border-[#4c4c54] hover:text-white"
        >
          <span>查看英文原版 Software Factory</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[#0b0d0b] text-[#f4f4f3]">
      {/* Top Header */}
      <header className="sticky top-0 z-30 flex h-[54px] shrink-0 items-center gap-2 border-b border-[#242428] bg-[#0e100f]/92 px-3 backdrop-blur-md md:h-[58px] md:gap-3 md:px-4">
        {/* Tablet sidebar drawer trigger */}
        <button
          type="button"
          onClick={() => onToggleSidebar(!sidebarOpen)}
          aria-label="展开团队与制作进度"
          className="hidden h-9 w-9 items-center justify-center rounded-xl border border-[#2d2d32] bg-[#18181b] text-[#d4d4d8] hover:border-[#4b4b52] md:inline-flex xl:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        {/* Brand */}
        <button
          type="button"
          onClick={() => onChangeView('board')}
          className="flex min-w-0 items-center gap-2.5 text-left"
        >
          <div
            className="straw-sprite-painting h-8 w-8 shrink-0 rounded-full border border-[#e3ca9e]/80 shadow md:h-9 md:w-9"
            style={
              artwork.custom
                ? { backgroundImage: `url("${artwork.previewUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
                : undefined
            }
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[15px] font-bold tracking-tight text-white md:text-[17px]">
                麦秆画创作工坊
              </span>
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  engineOnline ? 'bg-[#82d1af] shadow-[0_0_8px_#82d1af]' : 'bg-[#f2b476]'
                }`}
                title={engineLabel}
              />
            </div>
            <div className="hidden truncate text-[11px] text-[#8d8d95] md:block">
              {artwork.title} · {engineLabel} · {autoSchedule ? 'Orca 自动编排' : '手动确认模式'}
            </div>
          </div>
        </button>

        {/* Center view switcher (md+) */}
        <div className="ml-2 hidden shrink-0 items-center rounded-xl border border-[#28282c] bg-[#141416] p-1 md:flex">
          {(
            [
              { key: 'board', shortLabel: '制作台', label: '制作台', icon: FolderKanban, active: false, onClick: () => onChangeView('board') },
              { key: 'crew', shortLabel: '协作', label: '协作现场', icon: Radio, active: activeView === 'crew' && !crewPaint, onClick: () => onChangeView('crew', false, false) },
              { key: 'paint', shortLabel: '共绘', label: '矢量共绘', icon: PenTool, active: activeView === 'crew' && crewPaint, onClick: () => onChangeView('crew', true, true) },
              { key: 'dag', shortLabel: '编排', label: '流程编排', icon: GitBranch, active: activeView === 'dag', onClick: () => onChangeView('dag') },
            ] as const
          ).map(({ key, shortLabel, label, icon: Icon, active, onClick }) => (
              <button
                key={key}
                type="button"
                onClick={onClick}
                className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition lg:px-3 ${
                  active ? 'text-white' : 'text-[#96969e] hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="desktop-view-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[#27272c] ring-1 ring-white/10"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                <span className="relative z-10 xl:hidden">{shortLabel}</span>
                <span className="relative z-10 hidden xl:inline">{label}</span>
              </button>
          ))}
        </div>

        <div className="flex-1" />

        {/* Search button */}
        <button
          type="button"
          onClick={() => onOpenModal('search')}
          aria-label="搜索任务与成员"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-[#2c2c31] bg-[#171719] text-[#a6a6ae] transition hover:border-[#494952] hover:text-white md:h-9 md:w-9 xl:w-auto xl:gap-2 xl:px-3"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="hidden text-xs xl:inline">搜索任务…</span>
          <kbd className="hidden rounded bg-white/6 px-1.5 py-0.5 font-mono text-[10px] text-[#888] xl:inline">
            ⌘K
          </kbd>
        </button>

        {/* Dispatch pending (md+) */}
        <button
          type="button"
          title={mode==='local'?'开启自动调度并提交就绪任务':'批量提交就绪任务'}
          onClick={onRunPending}
          className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#3a6c52] bg-[#1b2e24] px-2.5 text-xs font-semibold text-[#82d1af] transition hover:bg-[#223b2e] md:inline-flex lg:px-3"
        >
          <Play className="h-3.5 w-3.5 shrink-0 fill-current" />
          <span className="lg:hidden">调度</span>
          <span className="hidden lg:inline">调度待制作</span>
          {readyCount > 0 && (
            <span className="rounded-full bg-[#82d1af]/20 px-1.5 py-0.2 font-mono text-[11px]">{readyCount}</span>
          )}
        </button>

        {/* Review Queue button (md+) */}
        <button
          type="button"
          onClick={() => onOpenModal('review')}
          className={`hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold transition md:inline-flex lg:px-3 ${
            reviewCount > 0
              ? 'border-[#b5804a] bg-[#302114] text-[#f6c48d] hover:bg-[#3d2918]'
              : 'border-[#2f2f34] bg-[#18181b] text-[#c8c8ce] hover:border-[#4b4b52]'
          }`}
        >
          <CheckSquare className="h-3.5 w-3.5 shrink-0" />
          <span className="lg:hidden">审核</span>
          <span className="hidden lg:inline">审核作品</span>
          <span className="rounded-full bg-white/10 px-1.5 font-mono text-[11px]">{reviewCount}</span>
        </button>

        {/* New Task primary button */}
        <button
          type="button"
          onClick={() => onOpenModal('new-job')}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#ff7e17] px-3 text-xs font-semibold text-[#111] shadow-[0_4px_16px_rgba(255,126,23,0.35)] transition hover:bg-[#ff9138] md:min-h-[36px] lg:px-3.5"
        >
          <Plus className="h-4 w-4 shrink-0 stroke-[2.5]" />
          <span className="hidden md:inline lg:hidden">新建</span>
          <span className="md:hidden lg:inline">新建任务</span>
        </button>
      </header>

      {/* Workspace Body */}
      <div className="relative flex min-h-0 flex-1">
        {/* Desktop Icon Rail (xl+) */}
        <nav
          aria-label="主导航"
          className="hidden w-[52px] shrink-0 flex-col items-center gap-2 border-r border-[#222226] bg-[#0e100f] py-3 xl:flex 2xl:w-[60px]"
        >
          {(
            [
              { id: 'board', label: '制作台', icon: LayoutGrid, active: false, onClick: () => onChangeView('board') },
              { id: 'crew', label: '协作现场', icon: Radio, active: activeView === 'crew' && !crewPaint, onClick: () => onChangeView('crew', false, false) },
              { id: 'paint', label: '矢量共绘', icon: PenTool, active: activeView === 'crew' && crewPaint, onClick: () => onChangeView('crew', true, true) },
              { id: 'dag', label: '流程编排', icon: GitBranch, active: activeView === 'dag', onClick: () => onChangeView('dag') },
              { id: 'artwork', label: '作品档案与画芯', icon: ImageIcon, active: false, onClick: () => onOpenModal('artwork') },
              { id: 'review', label: '待审核队列', icon: CheckSquare, active: false, badge: reviewCount, onClick: () => onOpenModal('review') },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-label={item.label}
                onClick={item.onClick}
                className={`relative flex h-11 w-11 items-center justify-center rounded-xl transition ${
                  item.active
                    ? 'bg-[#26272b] text-white ring-1 ring-white/15'
                    : 'text-[#8e8e96] hover:bg-white/6 hover:text-white'
                }`}
              >
                <Icon className="h-5 w-5" />
                {'badge' in item && item.badge > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ff7e17] px-1 text-[10px] font-bold text-[#111]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          <div className="flex-1" />

          <button
            type="button"
            title="引擎与编排设置"
            aria-label="引擎与编排设置"
            onClick={() => onOpenModal('settings')}
            className="relative flex h-11 w-11 items-center justify-center rounded-xl text-[#8e8e96] transition hover:bg-white/6 hover:text-white"
          >
            <Settings className="h-5 w-5" />
            <span
              className={`absolute bottom-2 right-2 h-2 w-2 rounded-full ${
                engineOnline ? 'bg-[#82d1af]' : 'bg-[#f2b476]'
              }`}
            />
          </button>
        </nav>

        {/* Desktop persistent Sidebar (xl+) */}
        {activeView !== 'crew' && <aside className="hidden w-[224px] shrink-0 border-r border-[#222226] bg-[#121314] xl:block 2xl:w-[258px]">
          {sidebarContent}
        </aside>}

        {/* Tablet slide-over Sidebar Drawer (md..lg) */}
        <AnimatePresence>
          {sidebarOpen && (
            <div className="fixed inset-0 z-40 flex xl:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => onToggleSidebar(false)}
                className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
              />
              <motion.aside
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                className="relative z-10 flex h-full w-[300px] max-w-[85vw] flex-col border-r border-[#2c2c32] bg-[#141517] shadow-2xl"
              >
                <div className="flex h-13 items-center justify-between border-b border-[#26262a] px-4">
                  <span className="text-sm font-semibold text-white">团队与制作进度</span>
                  <button
                    type="button"
                    onClick={() => onToggleSidebar(false)}
                    aria-label="关闭侧边栏"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#a1a1a8] hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="min-h-0 flex-1">{sidebarContent}</div>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Content Area */}
        <main className="min-w-0 flex-1 overflow-x-clip px-3 pb-[calc(76px+env(safe-area-inset-bottom,0px))] pt-3 md:px-4 md:pb-6 md:pt-4 2xl:px-5">
          {children}
        </main>
      </div>

      {/* Desktop Status Footer (md+) */}
      <footer className="hidden h-9 shrink-0 items-center justify-between border-t border-[#222226] bg-[#0d0e0f] px-4 text-xs text-[#8d8d95] md:flex">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onOpenModal('settings')}
            className="inline-flex items-center gap-1.5 hover:text-white"
          >
            <Cpu className="h-3.5 w-3.5 text-[#82d1af]" />
            <span>{engineLabel}</span>
          </button>
          <span className="text-[#4a4a52]">|</span>
          <span>{activeView === 'crew' && '实际任务 · '}已采用 {approvedCount} · 待审核 {reviewCount} · 运行中 {workingCount}</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onOpenModal('artwork')}
            className="hover:text-white"
          >
            作品档案与导出
          </button>
          <a href="/reference.html" target="_blank" rel="noopener noreferrer" className="hover:text-white">
            原版对照
          </a>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Tab Bar (< md) */}
      <nav
        aria-label="移动端主导航"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#28282d] bg-[#111214]/95 backdrop-blur-lg md:hidden"
      >
        {(
          [
            { id: 'board', label: '制作台', icon: LayoutGrid, active: false, onClick: () => onChangeView('board') },
            { id: 'desks', label: '窗口', icon: Monitor, active: activeView === 'desks', onClick: () => onChangeView('desks') },
            { id: 'crew', label: '协作', icon: Radio, active: activeView === 'crew', onClick: () => onChangeView('crew',false) },
            { id: 'dag', label: '编排', icon: GitBranch, active: activeView === 'dag', onClick: () => onChangeView('dag') },
            { id: 'more', label: '更多', icon: MoreHorizontal, active: false, badge: reviewCount, onClick: () => onOpenModal('more') },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={tab.onClick}
              className={`relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition ${
                tab.active ? 'text-[#82d1af]' : 'text-[#96969e]'
              }`}
            >
              {tab.active && (
                <motion.span
                  layoutId="mobile-tab-indicator"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute top-0 h-[2px] w-10 rounded-full bg-[#82d1af]"
                />
              )}
              <span className="relative">
                <Icon className="h-5 w-5" />
                {'badge' in tab && tab.badge > 0 && (
                  <span className="absolute -right-2.5 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ff7e17] px-1 text-[10px] font-bold text-[#111]">
                    {tab.badge}
                  </span>
                )}
              </span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
