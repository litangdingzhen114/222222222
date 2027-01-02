import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useEffect } from 'react';
import { ProductionDesk } from './components/production/ProductionDesk.tsx';
import { KanbanBoard } from './components/board/KanbanBoard.tsx';
import { CrewStrip, useExchanges } from './components/crew/CrewStrip.tsx';
import { WorkDesks } from './components/desks/WorkDesks.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { ArtworkLibraryModal } from './components/modals/ArtworkLibraryModal.tsx';
import { EngineSettingsModal } from './components/modals/EngineSettingsModal.tsx';
import { MobileMoreSheet } from './components/modals/MobileMoreSheet.tsx';
import { NewJobModal } from './components/modals/NewJobModal.tsx';
import { ReviewQueueModal } from './components/modals/ReviewQueueModal.tsx';
import { SearchModal } from './components/modals/SearchModal.tsx';
import { TaskDetailDrawer } from './components/modals/TaskDetailDrawer.tsx';
import { useStudioStore } from './store/useStudioStore.ts';

const CrewView = lazy(() => import('./components/crew/CrewView.tsx'));
const OrcaDagView = lazy(() => import('./components/graph/OrcaDagView.tsx'));

export function App() {
  const bootstrap = useStudioStore((s) => s.bootstrap);
  const loading = useStudioStore((s) => s.loading);
  const mode = useStudioStore((s) => s.mode);
  const artwork = useStudioStore((s) => s.artwork);
  const jobs = useStudioStore((s) => s.jobs);
  const comfy = useStudioStore((s) => s.comfy);
  const autoSchedule = useStudioStore((s) => s.autoSchedule);
  const activeView = useStudioStore((s) => s.activeView);
  const crewDemo = useStudioStore((s) => s.crewDemo);
  const crewPaint = useStudioStore((s) => s.crewPaint);
  const exchanges = useExchanges();
  const filterKind = useStudioStore((s) => s.filterKind);
  const mobileLane = useStudioStore((s) => s.mobileLane);
  const sidebarOpen = useStudioStore((s) => s.sidebarOpen);
  const selectedJobId = useStudioStore((s) => s.selectedJobId);
  const activeModal = useStudioStore((s) => s.activeModal);
  const recentApprovedIds = useStudioStore((s) => s.recentApprovedIds);
  const startingComfy = useStudioStore((s) => s.startingComfy);
  const toast = useStudioStore((s) => s.toast);

  const setActiveView = useStudioStore((s) => s.setActiveView);
  const setFilterKind = useStudioStore((s) => s.setFilterKind);
  const setMobileLane = useStudioStore((s) => s.setMobileLane);
  const setSidebarOpen = useStudioStore((s) => s.setSidebarOpen);
  const openJobDetail = useStudioStore((s) => s.openJobDetail);
  const openModal = useStudioStore((s) => s.openModal);
  const createJob = useStudioStore((s) => s.createJob);
  const updateJob = useStudioStore((s) => s.updateJob);
  const connectDependencies = useStudioStore((s) => s.connectDependencies);
  const removeDependency = useStudioStore((s) => s.removeDependency);
  const runJob = useStudioStore((s) => s.runJob);
  const cancelJob = useStudioStore((s) => s.cancelJob);
  const approveJob = useStudioStore((s) => s.approveJob);
  const rejectJob = useStudioStore((s) => s.rejectJob);
  const approveAll = useStudioStore((s) => s.approveAll);
  const runPendingQueue = useStudioStore((s) => s.runPendingQueue);
  const toggleAutoSchedule = useStudioStore((s) => s.toggleAutoSchedule);
  const uploadArtwork = useStudioStore((s) => s.uploadArtwork);
  const resetArtwork = useStudioStore((s) => s.resetArtwork);
  const exportApprovedZip = useStudioStore((s) => s.exportApprovedZip);
  const resetWorkspace = useStudioStore((s) => s.resetWorkspace);
  const refreshComfy = useStudioStore((s) => s.refreshComfy);
  const startLocalComfy = useStudioStore((s) => s.startLocalComfy);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Reset scroll offset when switching top-level views (prevents stale offset on mobile tab switch)
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeView]);

  // Global keyboard shortcuts (⌘K / Ctrl+K for search)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openModal(activeModal === 'search' ? null : 'search');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, openModal]);

  const selectedJob = selectedJobId !== null ? jobs.find((j) => j.id === selectedJobId) ?? null : null;

  return (
    <>
      <AppShell
        mode={mode}
        artwork={artwork}
        jobs={jobs}
        comfy={comfy}
        autoSchedule={autoSchedule}
        activeView={activeView}
        crewPaint={crewPaint}
        sidebarOpen={sidebarOpen}
        onChangeView={setActiveView}
        onToggleSidebar={setSidebarOpen}
        onOpenModal={openModal}
        onRunPending={() => void runPendingQueue()}
        onSelectJob={openJobDetail}
      >
        {loading ? (
          <div className="flex min-h-[340px] flex-col items-center justify-center gap-3 text-sm text-[#8d8d95]">
            <span className="h-8 w-8 animate-spin rounded-full border-2 border-[#383840] border-t-[#82d1af]" />
            <span>正在连接麦秆画多 Agent 创作工坊…</span>
          </div>
        ) : activeView === 'board' ? (
          <ProductionDesk />
        ) : activeView === 'crew' ? (
          <Suspense fallback={<div className="p-8 text-center text-sm text-zinc-400">正在连接协作现场…</div>}>
            <CrewView
              key={crewPaint ? 'paint' : crewDemo ? 'sample' : 'live'}
              jobs={jobs}
              artwork={artwork}
              demo={crewDemo}
              paint={crewPaint}
              events={exchanges}
              comfy={comfy}
              local={mode === 'local'}
              onSettings={() => openModal('settings')}
              onSetMode={(demo, paint) => setActiveView('crew', demo, paint)}
              onSelectJob={openJobDetail}
              onReview={() => openModal('review')}
              onArtwork={() => openModal('artwork')}
            />
          </Suspense>
        ) : activeView === 'dag' ? (
          <Suspense
            fallback={
              <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-[#2a2a30] bg-[#121315] text-sm text-[#8d8d95]">
                正在加载 Orca 多 Agent DAG 编排画布…
              </div>
            }
          >
            <OrcaDagView
              jobs={jobs}
              artwork={artwork}
              autoSchedule={autoSchedule}
              onToggleAutoSchedule={() => void toggleAutoSchedule()}
              onSelectWorkflow={(kind) => {
                setFilterKind(kind);
                setActiveView('kanban');
              }}
              onSelectJob={openJobDetail}
              onOpenArtwork={() => openModal('artwork')}
              onConnectDep={(src, dst) => void connectDependencies(src, dst)}
              onRemoveDep={(src, dst) => void removeDependency(src, dst)}
            />
          </Suspense>
        ) : (
          <div className="flex flex-col gap-5">
            <CrewStrip jobs={jobs} events={exchanges} onOpen={(demo) => setActiveView('crew', demo)} />
            {activeView !== 'desks' && (
              <KanbanBoard
                jobs={jobs}
                filterKind={filterKind}
                mobileLane={mobileLane}
                recentApprovedIds={recentApprovedIds}
                onClearFilter={() => setFilterKind(null)}
                onSelectMobileLane={setMobileLane}
                onSelectJob={openJobDetail}
                onRunPending={() => void runPendingQueue()}
              />
            )}
            <div className={activeView === 'kanban' ? 'hidden md:block' : 'block'}>
              <WorkDesks jobs={jobs} artwork={artwork} onSelectJob={openJobDetail} />
            </div>
          </div>
        )}
      </AppShell>

      {/* Modals & Mobile Bottom Sheets */}
      <AnimatePresence>
        {selectedJob && (
          <TaskDetailDrawer
            key={`detail-${selectedJob.id}`}
            job={selectedJob}
            allJobs={jobs}
            artwork={artwork}
            mode={mode}
            onClose={() => openJobDetail(null)}
            onSave={updateJob}
            onRun={runJob}
            onCancel={cancelJob}
            onApprove={approveJob}
            onReject={rejectJob}
          />
        )}

        {activeModal === 'new-job' && (
          <NewJobModal
            key="modal-new-job"
            existingJobs={jobs}
            onClose={() => openModal(null)}
            onCreate={createJob}
          />
        )}

        {activeModal === 'artwork' && (
          <ArtworkLibraryModal
            key="modal-artwork"
            artwork={artwork}
            jobs={jobs}
            onClose={() => openModal(null)}
            onUploadArtwork={uploadArtwork}
            onResetArtwork={resetArtwork}
            onExportZip={exportApprovedZip}
            onSelectJob={openJobDetail}
          />
        )}

        {activeModal === 'review' && (
          <ReviewQueueModal
            key="modal-review"
            jobs={jobs}
            artwork={artwork}
            onClose={() => openModal(null)}
            onApprove={approveJob}
            onApproveAll={approveAll}
            onSelectJob={openJobDetail}
            onExportZip={exportApprovedZip}
          />
        )}

        {activeModal === 'search' && (
          <SearchModal
            key="modal-search"
            jobs={jobs}
            onClose={() => openModal(null)}
            onSelectJob={openJobDetail}
          />
        )}

        {activeModal === 'settings' && (
          <EngineSettingsModal
            key="modal-settings"
            mode={mode}
            comfy={comfy}
            autoSchedule={autoSchedule}
            startingComfy={startingComfy}
            onClose={() => openModal(null)}
            onToggleAutoSchedule={toggleAutoSchedule}
            onRefreshComfy={refreshComfy}
            onStartLocalComfy={startLocalComfy}
            onResetWorkspace={resetWorkspace}
          />
        )}

        {activeModal === 'more' && (
          <MobileMoreSheet
            key="modal-more"
            artwork={artwork}
            jobs={jobs}
            onClose={() => openModal(null)}
            onOpenModal={openModal}
            onExportZip={exportApprovedZip}
          />
        )}
      </AnimatePresence>

      {/* Live Toast Feedback */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            className={`fixed bottom-20 left-1/2 z-[60] max-w-[92vw] -translate-x-1/2 rounded-xl border px-4 py-2.5 text-center text-sm font-medium shadow-2xl backdrop-blur-md md:bottom-12 ${
              toast.tone === 'error'
                ? 'border-[#8f3f3f] bg-[#2a1515]/95 text-[#ffb4b4]'
                : toast.tone === 'success'
                  ? 'border-[#3b7a5b] bg-[#162920]/95 text-[#9ee6c7]'
                  : 'border-[#3e3e46] bg-[#1e1f22]/95 text-[#f0f0f2]'
            }`}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
