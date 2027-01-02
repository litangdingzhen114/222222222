import { useCallback, useEffect, useRef, useState } from 'react';
import { MEMBERS } from '../../../shared/constants.ts';
import type { Job } from '../../../shared/types.ts';
import { REVIEW, type Exchange } from './collaboration.ts';
import { HOLD, liveCamera, RECENT, sampleCamera } from './direction.ts';

export function setViewFlag(flag: 'wide' | 'follow' | 'paint', enabled: boolean) {
  const url = new URL(window.location.href);
  if (enabled) url.searchParams.set(flag, '1');
  else url.searchParams.delete(flag);
  if (url.href !== window.location.href) history.replaceState(history.state, '', url);
}

export function useCamera(demo: boolean, reduced: boolean, time: number, jobs: Job[], events: Exchange[]) {
  const [following, setFollowing] = useState(() => !reduced && new URLSearchParams(location.search).get('follow') === '1');
  const [pinned, pin] = useState<number | null>(null);
  const [jobId, setJobId] = useState<number>();
  const [live, cut] = useState<number | null>(null);
  const [wide, setWide] = useState(() => new URLSearchParams(location.search).get('wide') === '1');
  const widen = useCallback((enable: boolean) => {
    setWide(enable);
    setViewFlag('wide', enable);
  }, []);
  const lastCut = useRef(0);
  const auto = following && !reduced;
  const selected = auto ? (demo ? sampleCamera(time) : live) : pinned;
  const inspected = selected === REVIEW ? null : selected;

  // During a burst, keep the current shot readable and then pick the newest
  // handoff. Do not queue a replay of events that have already finished.
  useEffect(() => {
    if (!auto || demo) {
      lastCut.current = 0;
      cut(null);
      return;
    }
    let wake: number;
    const update = () => {
      const now = Date.now();
      const next = liveCamera(jobs, events, now);
      const remaining = lastCut.current + HOLD - now;
      if (next !== live && remaining > 0) {
        wake = window.setTimeout(update, remaining);
      } else if (next !== live) {
        lastCut.current = now;
        cut(next);
      } else {
        const latest = events.find(e => e.to != null);
        if (latest && latest.at + RECENT > now) wake = window.setTimeout(update, latest.at + RECENT - now + 1);
      }
    };
    update();
    return () => window.clearTimeout(wake);
  }, [auto, demo, events, jobs, live]);

  const switchTracking = useCallback((enable: boolean) => {
    setFollowing(enable);
    setViewFlag('follow', enable);
  }, []);
  const open = useCallback((id: number, job?: number) => {
    switchTracking(false);
    setJobId(job);
    pin(id);
  }, [switchTracking]);
  const clear = useCallback(() => {
    setJobId(undefined);
    switchTracking(false);
    pin(null);
  }, [switchTracking]);
  const track = () => {
    setJobId(undefined);
    pin(null);
    switchTracking(!auto);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || document.querySelector('[role="dialog"]')) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'Escape') {
        if (selected != null || auto) clear();
        else widen(false);
      } else if (inspected != null && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        const count = MEMBERS.length;
        open(((inspected >= count ? 0 : inspected) + dir + count) % count);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [inspected, auto, selected, open, clear, widen]);

  return { inspected, focused: pinned, jobId, clear, open, track, auto, wide, widen };
}
