import { useEffect, useRef, type RefObject } from 'react';
import { EC } from '@/lib/codes';
import { setMediaActive, track } from '@/lib/t';

function mergeRanges(seconds: Set<number>): Array<[number, number]> {
  if (seconds.size === 0) return [];
  const sorted = Array.from(seconds).sort((a, b) => a - b);
  const ranges: Array<[number, number]> = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push([start, prev]);
      start = cur;
      prev = cur;
    }
  }
  ranges.push([start, prev]);
  return ranges;
}

export function useVideoTracking(
  videoRef: RefObject<HTMLVideoElement | null>,
  sourceType: 'direct' | 'youtube'
) {
  const watchedBufRef = useRef<Set<number>>(new Set());
  const lastTimeRef = useRef(0);
  const seekingFromRef = useRef<number | null>(null);
  const seekDebounceRef = useRef<number | null>(null);
  const bufStartRef = useRef<number | null>(null);
  const endedOnceRef = useRef(false);
  const passed90Ref = useRef(false);

  useEffect(() => {
    track(EC.VID_SRC, { src: sourceType }, 'video');
  }, [sourceType]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || sourceType !== 'direct') return;

    const flushCoverage = () => {
      if (watchedBufRef.current.size === 0) return;
      const r = mergeRanges(watchedBufRef.current);
      watchedBufRef.current.clear();
      const dur = Number.isFinite(el.duration) ? Math.round(el.duration) : 0;
      track(EC.VID_COV, { r, dur }, 'video');
    };

    const covInterval = window.setInterval(flushCoverage, 12_000);

    const onPlay = () => {
      setMediaActive(true);
      const pos = Math.round(el.currentTime);
      const dur = Number.isFinite(el.duration) ? Math.round(el.duration) : 0;
      const isReplay = endedOnceRef.current || (passed90Ref.current && pos < 5);
      if (isReplay) endedOnceRef.current = false;
      track(EC.VID_PLAY, { pos, dur, ...(isReplay ? { replay: true } : {}) }, 'video');
    };

    const onPause = () => {
      setMediaActive(false);
      flushCoverage();
      if (!el.ended) {
        track(EC.VID_PAUSE, { pos: Math.round(el.currentTime) }, 'video');
      }
    };

    const onTimeUpdate = () => {
      const cur = el.currentTime;
      const delta = cur - lastTimeRef.current;
      // Only count real playback (ignore seek jumps > 1.5s)
      if (!el.paused && !el.seeking && delta >= 0 && delta <= 1.5) {
        watchedBufRef.current.add(Math.floor(cur));
      }
      if (el.duration > 0 && cur / el.duration >= 0.9) {
        passed90Ref.current = true;
      }
      lastTimeRef.current = cur;
    };

    const onSeeking = () => {
      if (seekingFromRef.current === null) {
        seekingFromRef.current = lastTimeRef.current;
      }
    };

    const onSeeked = () => {
      const from = seekingFromRef.current ?? lastTimeRef.current;
      const to = el.currentTime;
      if (seekDebounceRef.current !== null) window.clearTimeout(seekDebounceRef.current);
      seekDebounceRef.current = window.setTimeout(() => {
        seekingFromRef.current = null;
        const diff = to - from;
        if (Math.abs(diff) < 1) return;
        const dir = diff < -2 ? 'back' : diff > 2 ? 'fwd' : diff < 0 ? 'back' : 'fwd';
        track(EC.VID_SEEK, { from: Math.round(from), to: Math.round(to), dir }, 'video');
      }, 280);
    };

    const onEnded = () => {
      setMediaActive(false);
      endedOnceRef.current = true;
      flushCoverage();
      track(EC.VID_END, { dur: Math.round(el.duration || 0) }, 'video');
    };

    const onWaiting = () => {
      if (bufStartRef.current === null) bufStartRef.current = Date.now();
    };

    const onPlaying = () => {
      if (bufStartRef.current !== null) {
        const ms = Date.now() - bufStartRef.current;
        bufStartRef.current = null;
        if (ms > 150) track(EC.VID_BUF, { ms }, 'video');
      }
    };

    const onVolumeChange = () => {
      track(
        EC.VID_VOL,
        { value: Math.round(el.volume * 100) / 100, muted: el.muted },
        'video'
      );
    };

    const onRateChange = () => {
      track(EC.VID_SPEED, { value: el.playbackRate }, 'video');
    };

    const onError = () => {
      track(EC.VID_ERR, { code: el.error?.code ?? 0 }, 'video');
    };

    const onFs = () => {
      track(EC.VID_FS, { on: Boolean(document.fullscreenElement) }, 'video');
    };

    const onWebkitBeginFs = () => {
      track(EC.VID_FS, { on: true }, 'video');
    };

    const onWebkitEndFs = () => {
      track(EC.VID_FS, { on: false }, 'video');
    };

    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('seeking', onSeeking);
    el.addEventListener('seeked', onSeeked);
    el.addEventListener('ended', onEnded);
    el.addEventListener('waiting', onWaiting);
    el.addEventListener('playing', onPlaying);
    el.addEventListener('volumechange', onVolumeChange);
    el.addEventListener('ratechange', onRateChange);
    el.addEventListener('error', onError);
    el.addEventListener('webkitbeginfullscreen', onWebkitBeginFs);
    el.addEventListener('webkitendfullscreen', onWebkitEndFs);
    document.addEventListener('fullscreenchange', onFs);

    return () => {
      window.clearInterval(covInterval);
      if (seekDebounceRef.current !== null) window.clearTimeout(seekDebounceRef.current);
      flushCoverage();
      setMediaActive(false);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('seeking', onSeeking);
      el.removeEventListener('seeked', onSeeked);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('waiting', onWaiting);
      el.removeEventListener('playing', onPlaying);
      el.removeEventListener('volumechange', onVolumeChange);
      el.removeEventListener('ratechange', onRateChange);
      el.removeEventListener('error', onError);
      el.removeEventListener('webkitbeginfullscreen', onWebkitBeginFs);
      el.removeEventListener('webkitendfullscreen', onWebkitEndFs);
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, [sourceType, videoRef]);
}
