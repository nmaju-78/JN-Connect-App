import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  computeVisibleRatio,
  selectActiveVideoId,
  type VideoCandidateMetrics,
  type ViewportBox,
} from '../lib/videoPlayback';

interface UseViewportVideoControllerOptions {
  rootRef?: RefObject<HTMLElement | null>;
  itemIdsKey: string;
  initialMuted?: boolean;
  activationThreshold?: number;
  deactivateThreshold?: number;
}

export function useViewportVideoController({
  rootRef,
  itemIdsKey,
  initialMuted = true,
  activationThreshold = 0.55,
  deactivateThreshold = 0.4,
}: UseViewportVideoControllerOptions) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [muted, setMutedState] = useState<boolean>(initialMuted);
  const [pausedByUserMap, setPausedByUserMap] = useState<Record<string, boolean>>({});

  const videoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());
  const containerRefs = useRef<Map<string, HTMLElement>>(new Map());
  const containerCallbacksRef = useRef<Map<string, (el: HTMLElement | null) => void>>(new Map());
  const videoCallbacksRef = useRef<Map<string, (el: HTMLVideoElement | null) => void>>(new Map());
  const ratiosRef = useRef<Map<string, number>>(new Map());
  const activeIdRef = useRef<string | null>(null);
  const mutedRef = useRef<boolean>(initialMuted);
  const manuallyPausedRef = useRef<Set<string>>(new Set());
  const programmaticWindowRef = useRef<Map<string, number>>(new Map());
  const playLocksRef = useRef<Set<string>>(new Set());
  const observerRef = useRef<IntersectionObserver | null>(null);
  const rafRef = useRef<number | null>(null);

  const getRootBox = useCallback((): ViewportBox | null => {
    if (typeof window === 'undefined') return null;
    if (rootRef) {
      const rootEl = rootRef.current;
      if (!rootEl) return null;
      const r = rootEl.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        height: r.height,
        width: r.width,
      };
    }
    const h = window.innerHeight || document.documentElement.clientHeight;
    const w = window.innerWidth || document.documentElement.clientWidth;
    return { top: 0, bottom: h, left: 0, right: w, height: h, width: w };
  }, [rootRef]);

  const stopVideoElement = useCallback((id: string | null, video: HTMLVideoElement) => {
    const needsMute = !video.muted;
    const needsPause = !video.paused;
    if (!needsMute && !needsPause) return;
    if (id) {
      programmaticWindowRef.current.set(id, performance.now() + 350);
    }
    if (needsMute) {
      video.muted = true;
    }
    if (needsPause) {
      video.pause();
    }
  }, []);

  const stopAllExcept = useCallback(
    (keepId: string | null) => {
      const keepVideo = keepId ? videoRefs.current.get(keepId) || null : null;
      videoRefs.current.forEach((video, id) => {
        if (id !== keepId) {
          stopVideoElement(id, video);
        }
      });
      if (typeof document !== 'undefined') {
        document.querySelectorAll('video').forEach((domVideo) => {
          if (domVideo !== keepVideo && domVideo.dataset.duetCompanion !== 'true') {
            if (!domVideo.muted) domVideo.muted = true;
            if (!domVideo.paused) {
              domVideo.pause();
            }
          }
        });
      }
    },
    [stopVideoElement]
  );

  const playActiveVideo = useCallback(
    async (id: string, video: HTMLVideoElement) => {
      stopAllExcept(id);
      if (video.muted !== mutedRef.current) {
        programmaticWindowRef.current.set(id, performance.now() + 350);
        video.muted = mutedRef.current;
      }

      if (!video.paused || playLocksRef.current.has(id)) {
        return;
      }

      playLocksRef.current.add(id);
      programmaticWindowRef.current.set(id, performance.now() + 350);

      try {
        await video.play();
      } catch (err) {
        // Android/iOS browsers may block unmuted play across newly scrolled elements without a fresh tap.
        // Retry muted so the visible video plays cleanly without failing silently.
        if (!video.muted && err instanceof DOMException && err.name === 'NotAllowedError') {
          programmaticWindowRef.current.set(id, performance.now() + 350);
          video.muted = true;
          mutedRef.current = true;
          setMutedState(true);
          try {
            await video.play();
          } catch {
            // Leave ready for direct user tap
          }
        }
      } finally {
        playLocksRef.current.delete(id);
      }
    },
    [stopAllExcept]
  );

  const evaluateVisibility = useCallback(() => {
    if (typeof document !== 'undefined' && document.hidden) {
      activeIdRef.current = null;
      setActiveId(null);
      stopAllExcept(null);
      return;
    }

    const rootBox = getRootBox();
    if (!rootBox) return;
    const rootCenterY = rootBox.top + rootBox.height / 2;

    const candidates: VideoCandidateMetrics[] = [];
    containerRefs.current.forEach((el, id) => {
      const rect = el.getBoundingClientRect();
      const ratio = computeVisibleRatio(
        {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
          height: rect.height,
          width: rect.width,
        },
        rootBox
      );
      ratiosRef.current.set(id, ratio);

      // Immediately pause & mute any video that has left the visible screen
      if (ratio < deactivateThreshold) {
        const video = videoRefs.current.get(id);
        if (video) {
          stopVideoElement(id, video);
        }
        // Reset manual pause flag when scrolled away so scrolling back plays normally
        if (manuallyPausedRef.current.has(id)) {
          manuallyPausedRef.current.delete(id);
          setPausedByUserMap((prev) => {
            if (!prev[id]) return prev;
            const next = { ...prev };
            delete next[id];
            return next;
          });
        }
      }

      const itemCenterY = rect.top + rect.height / 2;
      candidates.push({
        id,
        ratio,
        centerDistance: Math.abs(itemCenterY - rootCenterY),
      });
    });

    const nextActiveId = selectActiveVideoId(
      candidates,
      activeIdRef.current,
      activationThreshold,
      deactivateThreshold
    );

    if (nextActiveId !== activeIdRef.current) {
      activeIdRef.current = nextActiveId;
      setActiveId(nextActiveId);
    }

    stopAllExcept(nextActiveId);

    if (nextActiveId && !manuallyPausedRef.current.has(nextActiveId)) {
      const targetVideo = videoRefs.current.get(nextActiveId);
      if (targetVideo) {
        if (targetVideo.paused) {
          void playActiveVideo(nextActiveId, targetVideo);
        } else if (targetVideo.muted !== mutedRef.current) {
          programmaticWindowRef.current.set(nextActiveId, performance.now() + 350);
          targetVideo.muted = mutedRef.current;
        }
      }
    }
  }, [
    activationThreshold,
    deactivateThreshold,
    getRootBox,
    playActiveVideo,
    stopAllExcept,
    stopVideoElement,
  ]);

  const scheduleEvaluate = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      evaluateVisibility();
    });
  }, [evaluateVisibility]);

  const stopVideoElementRef = useRef(stopVideoElement);
  stopVideoElementRef.current = stopVideoElement;
  const evaluateVisibilityRef = useRef(evaluateVisibility);
  evaluateVisibilityRef.current = evaluateVisibility;
  const scheduleEvaluateRef = useRef(scheduleEvaluate);
  scheduleEvaluateRef.current = scheduleEvaluate;
  const stopAllExceptRef = useRef(stopAllExcept);
  stopAllExceptRef.current = stopAllExcept;

  useEffect(() => {
    const scrollTarget: HTMLElement | Window | null = rootRef
      ? rootRef.current
      : typeof window !== 'undefined'
      ? window
      : null;

    const handleScrollOrResize = () => {
      scheduleEvaluateRef.current();
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        () => {
          evaluateVisibilityRef.current();
        },
        {
          root: rootRef ? rootRef.current : null,
          threshold: [0, 0.2, 0.4, 0.55, 0.75, 1],
        }
      );
      observerRef.current = observer;

      containerRefs.current.forEach((el) => observer?.observe(el));
    }

    scrollTarget?.addEventListener('scroll', handleScrollOrResize, { passive: true });
    window.addEventListener('resize', handleScrollOrResize, { passive: true });

    const onVisibilityChange = () => {
      if (document.hidden) {
        activeIdRef.current = null;
        setActiveId(null);
        stopAllExceptRef.current(null);
      } else {
        evaluateVisibilityRef.current();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Evaluate immediately on mount / list change
    scheduleEvaluateRef.current();

    return () => {
      observer?.disconnect();
      observerRef.current = null;
      scrollTarget?.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      activeIdRef.current = null;
      stopAllExceptRef.current(null);
    };
  }, [itemIdsKey, rootRef]);

  const registerContainer = useCallback((id: string) => {
    let cb = containerCallbacksRef.current.get(id);
    if (!cb) {
      cb = (el: HTMLElement | null) => {
        const prev = containerRefs.current.get(id);
        if (prev && prev !== el) {
          observerRef.current?.unobserve(prev);
        }
        if (el) {
          containerRefs.current.set(id, el);
          if (prev !== el) {
            observerRef.current?.observe(el);
          }
        } else {
          containerRefs.current.delete(id);
          ratiosRef.current.delete(id);
        }
      };
      containerCallbacksRef.current.set(id, cb);
    }
    return cb;
  }, []);

  const registerVideo = useCallback((id: string) => {
    let cb = videoCallbacksRef.current.get(id);
    if (!cb) {
      cb = (el: HTMLVideoElement | null) => {
        if (el) {
          const prev = videoRefs.current.get(id);
          if (prev === el) return;
          videoRefs.current.set(id, el);
          if (id !== activeIdRef.current) {
            stopVideoElementRef.current(id, el);
          } else if (!manuallyPausedRef.current.has(id)) {
            scheduleEvaluateRef.current();
          }
        } else {
          const prev = videoRefs.current.get(id);
          if (prev) {
            stopVideoElementRef.current(id, prev);
          }
          videoRefs.current.delete(id);
        }
      };
      videoCallbacksRef.current.set(id, cb);
    }
    return cb;
  }, []);

  const setMuted = useCallback((nextMuted: boolean) => {
    mutedRef.current = nextMuted;
    setMutedState(nextMuted);
    const currentId = activeIdRef.current;
    if (currentId) {
      const video = videoRefs.current.get(currentId);
      if (video) {
        programmaticWindowRef.current.set(currentId, performance.now() + 350);
        video.muted = nextMuted;
      }
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted(!mutedRef.current);
  }, [setMuted]);

  const togglePlay = useCallback(
    (id: string) => {
      const video = videoRefs.current.get(id);
      if (!video) return;

      if (video.paused) {
        manuallyPausedRef.current.delete(id);
        setPausedByUserMap((prev) => {
          if (!prev[id]) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        activeIdRef.current = id;
        setActiveId(id);
        void playActiveVideo(id, video);
      } else {
        manuallyPausedRef.current.add(id);
        setPausedByUserMap((prev) => ({ ...prev, [id]: true }));
        stopVideoElement(id, video);
      }
    },
    [playActiveVideo, stopVideoElement]
  );

  const handleVideoPlay = useCallback(
    (id: string) => {
      const video = videoRefs.current.get(id);
      if (!video) return;

      // Never allow an offscreen video to keep playing
      const ratio = ratiosRef.current.get(id) ?? 1;
      if (ratio < deactivateThreshold) {
        stopVideoElement(id, video);
        return;
      }

      if (activeIdRef.current !== id) {
        activeIdRef.current = id;
        setActiveId(id);
      }
      manuallyPausedRef.current.delete(id);
      setPausedByUserMap((prev) => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      stopAllExcept(id);

      const until = programmaticWindowRef.current.get(id) ?? 0;
      if (performance.now() > until) {
        // User tapped Play directly: preserve user's sound preference on this active video
        programmaticWindowRef.current.set(id, performance.now() + 350);
        video.muted = mutedRef.current;
      }
    },
    [deactivateThreshold, stopAllExcept, stopVideoElement]
  );

  const handleVideoPause = useCallback(
    (id: string) => {
      const video = videoRefs.current.get(id);
      if (video && (video.ended || video.seeking)) {
        return;
      }
      const until = programmaticWindowRef.current.get(id) ?? 0;
      if (performance.now() <= until) {
        return;
      }
      const ratio = ratiosRef.current.get(id) ?? 0;
      if (activeIdRef.current === id && ratio >= deactivateThreshold) {
        manuallyPausedRef.current.add(id);
        setPausedByUserMap((prev) => ({ ...prev, [id]: true }));
      }
    },
    [deactivateThreshold]
  );

  const handleVideoVolumeChange = useCallback((id: string) => {
    const until = programmaticWindowRef.current.get(id) ?? 0;
    if (performance.now() <= until) {
      return;
    }
    if (activeIdRef.current !== id) {
      return;
    }
    const video = videoRefs.current.get(id);
    if (!video) return;
    mutedRef.current = video.muted;
    setMutedState(video.muted);
  }, []);

  return {
    activeId,
    muted,
    pausedByUserMap,
    registerContainer,
    registerVideo,
    setMuted,
    toggleMute,
    togglePlay,
    handleVideoPlay,
    handleVideoPause,
    handleVideoVolumeChange,
  };
}
