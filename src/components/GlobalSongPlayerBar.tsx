import React, { useEffect } from 'react';
import { Disc3, Pause, Play, SkipForward, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../store';
import { shouldPauseSongForVideo, useSongPlayerStore } from '../stores/songPlayerStore';

/**
 * Mounted once at the app shell root:
 * 1) Keeps Song Lab music playing seamlessly across pages when Background Play is ON.
 * 2) Auto-pauses music whenever a Reel or any audible video begins playing.
 * 3) Displays a sleek floating blue mini-player pill outside Song Lab.
 */
export default function GlobalSongPlayerBar({ currentPage }: { currentPage: string }) {
  const pushPage = useAppStore((s) => s.pushPage);
  const {
    activeTrack,
    isPlaying,
    bgPlayEnabled,
    showMiniBar,
    autoPausedByVideo,
    togglePlayPause,
    playRelative,
    dismissMiniBar,
    pauseForVideo,
    pauseIfBackgroundDisabled,
    clearAutoPauseNotice,
    setFullScreen,
  } = useSongPlayerStore(
    useShallow((s) => ({
      activeTrack: s.activeTrack,
      isPlaying: s.isPlaying,
      bgPlayEnabled: s.bgPlayEnabled,
      showMiniBar: s.showMiniBar,
      autoPausedByVideo: s.autoPausedByVideo,
      togglePlayPause: s.togglePlayPause,
      playRelative: s.playRelative,
      dismissMiniBar: s.dismissMiniBar,
      pauseForVideo: s.pauseForVideo,
      pauseIfBackgroundDisabled: s.pauseIfBackgroundDisabled,
      clearAutoPauseNotice: s.clearAutoPauseNotice,
      setFullScreen: s.setFullScreen,
    }))
  );

  // Stop playback when leaving Song Lab if the user disabled Background Play
  useEffect(() => {
    if (currentPage !== 'song-lab') {
      pauseIfBackgroundDisabled();
    }
  }, [currentPage, pauseIfBackgroundDisabled]);

  // Capture-phase global video listener: auto-pause background music whenever a Reel or video plays
  useEffect(() => {
    const onMediaPlay = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLVideoElement)) return;
      const state = useSongPlayerStore.getState();
      const page = useAppStore.getState().currentPage;
      const isReelsOrMedia = page === 'home' || Boolean(useAppStore.getState().viewingReel);
      if (
        shouldPauseSongForVideo({
          songPlaying: state.isPlaying,
          videoMuted: target.muted || target.volume === 0,
          isReelsOrMediaRoute: isReelsOrMedia,
        })
      ) {
        pauseForVideo();
      }
    };

    document.addEventListener('play', onMediaPlay, true);
    return () => {
      document.removeEventListener('play', onMediaPlay, true);
    };
  }, [pauseForVideo]);

  // Auto-hide the brief "paused for video" toast
  useEffect(() => {
    if (!autoPausedByVideo) return;
    const t = window.setTimeout(() => clearAutoPauseNotice(), 2800);
    return () => window.clearTimeout(t);
  }, [autoPausedByVideo, clearAutoPauseNotice]);

  // Never show duplicate pill inside Song Lab itself
  if (currentPage === 'song-lab') return null;
  if (!activeTrack || !showMiniBar) return null;
  if (!isPlaying && !bgPlayEnabled && !autoPausedByVideo) return null;
  if (!isPlaying && !autoPausedByVideo) return null;

  return (
    <div
      data-testid="global-song-bg-player"
      className="fixed bottom-[76px] md:bottom-5 right-3 left-3 md:left-auto md:w-[336px] z-[90] flex flex-col items-end gap-1.5 pointer-events-none"
    >
      {autoPausedByVideo && (
        <div className="pointer-events-auto px-3 py-1 rounded-full bg-slate-900/90 text-sky-300 border border-sky-400/30 text-[11px] font-medium shadow-lg backdrop-blur-md">
          Music paused while video plays
        </div>
      )}

      <div className="pointer-events-auto w-full rounded-2xl border border-sky-400/25 bg-[#0b1220]/94 text-white shadow-[0_14px_40px_rgba(2,132,199,0.28)] backdrop-blur-xl px-2.5 py-2 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            pushPage('song-lab');
            setFullScreen(true);
          }}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
          aria-label="Open Song Lab player"
        >
          <div className="relative w-10 h-10 rounded-xl overflow-hidden shrink-0 ring-1 ring-sky-400/35">
            <img src={activeTrack.coverUrl} alt="" className="w-full h-full object-cover" />
            {isPlaying && (
              <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-sky-500 flex items-center justify-center">
                <Disc3 className="w-2.5 h-2.5 text-white animate-spin" />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold truncate">{activeTrack.title}</p>
            <p className="text-[11px] text-sky-300/80 truncate">{activeTrack.artist}</p>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={isPlaying ? 'Pause music' : 'Play music'}
            className="w-8 h-8 rounded-full bg-sky-500 hover:bg-sky-400 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-white" /> : <Play className="w-3.5 h-3.5 fill-white ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={() => playRelative(1)}
            aria-label="Next song"
            className="w-7 h-7 rounded-full hover:bg-white/10 text-white/80 flex items-center justify-center cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={dismissMiniBar}
            aria-label="Close mini player"
            className="w-7 h-7 rounded-full hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
