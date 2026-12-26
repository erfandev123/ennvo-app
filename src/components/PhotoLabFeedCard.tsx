import React, { useState } from 'react';
import { Sparkles, Bookmark, ExternalLink, Volume2, VolumeX, Play } from 'lucide-react';
import type { PhotoLabItem } from '../utils/photoLab';
import { useAppStore } from '../store';

export const PhotoLabFeedCard: React.FC<{ item: PhotoLabItem }> = React.memo(({ item }) => {
  const pushPage = useAppStore((s: any) => s.pushPage);
  const [muted, setMuted] = useState(true);
  const [saved, setSaved] = useState(false);

  const openPhotoLab = () => {
    try {
      sessionStorage.setItem('ennvo_open_photo_lab_id', item.id);
    } catch {}
    pushPage('photo-lab');
  };

  return (
    <article className="bg-white dark:bg-[#111318] border border-slate-200/80 dark:border-white/10 rounded-3xl overflow-hidden shadow-xs transition-colors">
      <div className="px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                {item.photographer || 'Ennvo Photo Lab'}
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-300 text-[10px] font-bold">
                Photo Lab
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {item.category ? `#${item.category}` : 'Aesthetic pick'} · Curated for your feed
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={openPhotoLab}
          className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
        >
          <span>Explore</span>
          <ExternalLink className="w-3 h-3" />
        </button>
      </div>

      {item.title && (
        <p className="px-4 pb-2.5 text-sm text-slate-800 dark:text-slate-200 leading-relaxed line-clamp-2">
          {item.title}
        </p>
      )}

      <div
        onClick={openPhotoLab}
        className="relative w-full bg-slate-950 overflow-hidden cursor-pointer max-h-[540px] flex items-center justify-center"
      >
        {item.isVideo && item.videoUrl ? (
          <>
            <video
              src={item.videoUrl}
              poster={item.thumbUrl || item.url}
              muted={muted}
              autoPlay
              loop
              playsInline
              className="w-full max-h-[540px] object-cover"
            />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMuted((m) => !m);
              }}
              className="absolute bottom-3 right-3 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
              aria-label={muted ? 'Unmute video' : 'Mute video'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-bold inline-flex items-center gap-1">
              <Play className="w-2.5 h-2.5 fill-white" /> Video
            </span>
          </>
        ) : (
          <img
            src={item.url || item.thumbUrl}
            alt={item.title || 'Photo Lab aesthetic'}
            loading="lazy"
            className="w-full max-h-[540px] object-cover"
          />
        )}
      </div>

      <div className="px-4 py-2.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <button
          type="button"
          onClick={openPhotoLab}
          className="font-semibold hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer"
        >
          View in Photo Lab
        </button>
        <button
          type="button"
          onClick={() => setSaved((s) => !s)}
          className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
            saved ? 'text-sky-600 bg-sky-50 dark:bg-sky-500/15' : 'hover:bg-slate-100 dark:hover:bg-white/10'
          }`}
          aria-label="Save aesthetic item"
        >
          <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
        </button>
      </div>
    </article>
  );
});
