import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Loader2,
  Music2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useAppStore } from '../store';
import { cleanMediaTitle, isVideoFile } from '../utils/audioExtractor';
import { publishPhotoLabItem, publishSongLabTrack } from '../services/labService';
import type { SongLabCategory, SongLabTrack } from '../utils/songLab';
import type { PhotoCategory, PhotoLabItem } from '../utils/photoLab';

interface LabUploadModalProps {
  isOpen: boolean;
  mode: 'song' | 'photo';
  initialVideoExtract?: boolean;
  onClose: () => void;
  onPublishedSong?: (track: SongLabTrack) => void;
  onPublishedPhoto?: (item: PhotoLabItem) => void;
}

const SONG_CATS: Array<{ id: Exclude<SongLabCategory, 'all' | 'saved' | 'studio'>; label: string }> = [
  { id: 'bangla', label: 'Bangla' },
  { id: 'hindi', label: 'Hindi' },
  { id: 'trending', label: 'Trending BD' },
  { id: 'lofi', label: 'Lo-fi' },
  { id: 'acoustic', label: 'Acoustic' },
  { id: 'pop', label: 'Pop' },
];

const PHOTO_CATS: Array<{ id: Exclude<PhotoCategory, 'all' | 'saved'>; label: string }> = [
  { id: 'bangladesh', label: 'Bangladesh' },
  { id: 'aesthetic', label: 'Aesthetic' },
  { id: 'trending', label: 'Trending' },
  { id: 'nature', label: 'Nature' },
  { id: 'style', label: 'Style' },
  { id: 'travel', label: 'Travel' },
];

export const LabUploadModal: React.FC<LabUploadModalProps> = ({
  isOpen,
  mode,
  initialVideoExtract = false,
  onClose,
  onPublishedSong,
  onPublishedPhoto,
}) => {
  const currentUser = useAppStore((s) => s.currentUser);
  const setUploadTask = useAppStore((s) => s.setUploadTask);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('');
  const [title, setTitle] = useState('');
  const [artistOrDesc, setArtistOrDesc] = useState('');
  const [songCat, setSongCat] = useState<Exclude<SongLabCategory, 'all' | 'saved' | 'studio'>>('bangla');
  const [photoCat, setPhotoCat] = useState<Exclude<PhotoCategory, 'all' | 'saved'>>('bangladesh');
  const [videoExtractOnly, setVideoExtractOnly] = useState(initialVideoExtract);

  const [isPublishing, setIsPublishing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageText, setStageText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successDone, setSuccessDone] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setVideoExtractOnly(initialVideoExtract);
    setErrorMsg(null);
    setSuccessDone(false);
    setProgress(0);
    setStageText('');
  }, [isOpen, initialVideoExtract, mode]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [previewUrl, coverPreviewUrl]);

  if (!isOpen || typeof document === 'undefined') return null;

  const resetAndClose = () => {
    if (isPublishing) return;
    setSelectedFile(null);
    setCoverFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setPreviewUrl('');
    setCoverPreviewUrl('');
    setTitle('');
    setArtistOrDesc('');
    setErrorMsg(null);
    setSuccessDone(false);
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    if (!title.trim()) {
      setTitle(cleanMediaTitle(file.name));
    }
    if (mode === 'song' && !artistOrDesc.trim()) {
      setArtistOrDesc(currentUser?.name || 'Ennvo Artist');
    }
    setErrorMsg(null);
    e.target.value = '';
  };

  const handleCoverChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverFile(file);
    setCoverPreviewUrl(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg(
        mode === 'song'
          ? 'Please select an audio track or video file first.'
          : 'Please select a photo or video first.'
      );
      return;
    }

    setIsPublishing(true);
    setErrorMsg(null);
    setProgress(8);
    setStageText(
      mode === 'song' && isVideoFile(selectedFile)
        ? 'Extracting clean audio from video...'
        : 'Preparing upload...'
    );

    const taskLabel = mode === 'song' ? 'Song Lab' : 'Photo Lab';
    setUploadTask({
      id: `lab-upload-${Date.now()}`,
      type: mode === 'photo' && isVideoFile(selectedFile) ? 'reel' : 'post',
      progress: 8,
      status: 'uploading',
      previewUrl: coverPreviewUrl || (!isVideoFile(selectedFile) && mode === 'photo' ? previewUrl : undefined),
    });

    try {
      if (mode === 'song') {
        const published = await publishSongLabTrack({
          file: selectedFile,
          coverFile,
          title: title.trim() || cleanMediaTitle(selectedFile.name),
          artist: artistOrDesc.trim() || currentUser?.name || 'Ennvo Artist',
          category: songCat,
          currentUser,
          onProgress: (pct, stage) => {
            setProgress(pct);
            if (stage) setStageText(stage);
            setUploadTask((prev: any) => (prev ? { ...prev, progress: pct } : null));
          },
        });
        setUploadTask({ id: published.id, type: 'post', progress: 100, status: 'success' });
        setSuccessDone(true);
        onPublishedSong?.(published);
        window.setTimeout(() => {
          setIsPublishing(false);
          setUploadTask(null);
          resetAndClose();
        }, 750);
      } else {
        const published = await publishPhotoLabItem({
          file: selectedFile,
          title: title.trim() || cleanMediaTitle(selectedFile.name),
          description: artistOrDesc.trim(),
          category: photoCat,
          currentUser,
          onProgress: (pct, stage) => {
            setProgress(pct);
            if (stage) setStageText(stage);
            setUploadTask((prev: any) => (prev ? { ...prev, progress: pct } : null));
          },
        });
        setUploadTask({
          id: published.id,
          type: published.isVideo ? 'reel' : 'post',
          progress: 100,
          status: 'success',
          previewUrl: published.thumbUrl,
        });
        setSuccessDone(true);
        onPublishedPhoto?.(published);
        window.setTimeout(() => {
          setIsPublishing(false);
          setUploadTask(null);
          resetAndClose();
        }, 750);
      }
    } catch (err: any) {
      const msg = err?.message || `Could not publish to ${taskLabel}. Please try again.`;
      setErrorMsg(msg);
      setIsPublishing(false);
      setUploadTask({ id: `lab-err-${Date.now()}`, type: 'post', progress: 0, status: 'error', error: msg });
      window.setTimeout(() => setUploadTask(null), 2600);
    }
  };

  const acceptAttr =
    mode === 'song'
      ? videoExtractOnly
        ? 'video/*,.mp4,.mov,.webm,.m4v,.mkv'
        : 'audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.mp4,.mov,.webm'
      : 'image/*,video/*,.jpg,.jpeg,.png,.webp,.avif,.mp4,.mov,.webm';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'song' ? 'Upload or Extract Song' : 'Upload to Photo Lab'}
      data-testid="lab-upload-modal"
      className="fixed inset-0 z-[220] bg-black/65 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={resetAndClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] bg-white dark:bg-[#0c1424] border border-slate-200 dark:border-white/12 text-slate-900 dark:text-white shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/80 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-full bg-[#0a84ff] text-white flex items-center justify-center shrink-0">
              {mode === 'song' ? <Music2 className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
            </span>
            <div>
              <h2 className="text-[15.5px] font-bold leading-tight">
                {mode === 'song' ? 'Upload or Extract Audio' : 'Publish to Photo Lab'}
              </h2>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                {mode === 'song'
                  ? 'Upload MP3/WAV or pick any video to extract clean sound'
                  : 'Share high-res photos or short videos to your profile & Photo Lab'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            disabled={isPublishing}
            aria-label="Close upload dialog"
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 flex items-center justify-center cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          <input
            ref={fileInputRef}
            type="file"
            accept={acceptAttr}
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={coverInputRef}
            type="file"
            accept="image/*"
            onChange={handleCoverChange}
            className="hidden"
          />

          {mode === 'song' && (
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100 dark:bg-white/[0.06]">
              <button
                type="button"
                onClick={() => setVideoExtractOnly(false)}
                className={`h-9 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  !videoExtractOnly
                    ? 'bg-white dark:bg-[#132038] text-[#0a84ff] shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Music2 className="w-3.5 h-3.5" />
                <span>Audio File</span>
              </button>
              <button
                type="button"
                onClick={() => setVideoExtractOnly(true)}
                className={`h-9 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  videoExtractOnly
                    ? 'bg-white dark:bg-[#132038] text-[#0a84ff] shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span>Extract from Video</span>
              </button>
            </div>
          )}

          {/* Media Picker Box */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isPublishing}
            className="w-full rounded-2xl border-2 border-dashed border-slate-300 dark:border-white/15 hover:border-[#0a84ff] bg-slate-50/70 dark:bg-white/[0.03] p-4 flex flex-col items-center justify-center text-center gap-2 transition-colors cursor-pointer"
          >
            {selectedFile ? (
              <div className="w-full flex items-center gap-3 text-left">
                {mode === 'photo' && previewUrl ? (
                  isVideoFile(selectedFile) ? (
                    <video
                      src={previewUrl}
                      muted
                      playsInline
                      className="w-16 h-16 rounded-xl object-cover bg-black shrink-0"
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt="Selected preview"
                      className="w-16 h-16 rounded-xl object-cover shrink-0"
                    />
                  )
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-[#0a84ff]/15 text-[#0a84ff] flex items-center justify-center shrink-0">
                    {isVideoFile(selectedFile) ? <Film className="w-5 h-5" /> : <Music2 className="w-5 h-5" />}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold truncate">{selectedFile.name}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                    {mode === 'song' && isVideoFile(selectedFile) ? ' · Video audio will be extracted' : ''}
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-[#0a84ff] shrink-0">Change</span>
              </div>
            ) : (
              <>
                <span className="w-11 h-11 rounded-full bg-[#0a84ff]/12 text-[#0a84ff] flex items-center justify-center">
                  {mode === 'song' && videoExtractOnly ? (
                    <Sparkles className="w-5 h-5" />
                  ) : (
                    <Upload className="w-5 h-5" />
                  )}
                </span>
                <p className="text-xs font-semibold">
                  {mode === 'song'
                    ? videoExtractOnly
                      ? 'Choose a Video to Extract Audio'
                      : 'Choose Audio or Video File'
                    : 'Choose Photo or Video'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {mode === 'song'
                    ? 'Supports MP3, WAV, M4A, MP4, MOV & WebM'
                    : 'Supports JPG, PNG, WebP, MP4 & MOV'}
                </p>
              </>
            )}
          </button>

          {/* Optional Cover Artwork for Song Lab */}
          {mode === 'song' && (
            <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                {coverPreviewUrl ? (
                  <img src={coverPreviewUrl} alt="Cover preview" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-slate-200 dark:bg-white/10 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-4 h-4 text-slate-500" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">Cover Artwork (Optional)</p>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                    {coverFile ? coverFile.name : 'Auto-captured from video or Studio default'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="h-8 px-3 rounded-full bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 text-[11px] font-semibold cursor-pointer shrink-0"
              >
                {coverFile ? 'Change' : 'Pick Cover'}
              </button>
            </div>
          )}

          {/* Title & Artist / Description */}
          <div className="space-y-3">
            <div>
              <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {mode === 'song' ? 'Track Title' : 'Pin Title'}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={mode === 'song' ? 'e.g. Dhaka Rain Acoustic' : 'e.g. Golden Hour Over Padma'}
                className="w-full h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 text-sm outline-none focus:border-[#0a84ff]"
              />
            </div>

            <div>
              <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {mode === 'song' ? 'Artist Name' : 'Caption / Description'}
              </label>
              <input
                type="text"
                value={artistOrDesc}
                onChange={(e) => setArtistOrDesc(e.target.value)}
                placeholder={mode === 'song' ? currentUser?.name || 'Artist name' : 'Write a short note...'}
                className="w-full h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 text-sm outline-none focus:border-[#0a84ff]"
              />
            </div>

            <div>
              <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Category
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(mode === 'song' ? SONG_CATS : PHOTO_CATS).map((cat) => {
                  const active = mode === 'song' ? songCat === cat.id : photoCat === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() =>
                        mode === 'song'
                          ? setSongCat(cat.id as Exclude<SongLabCategory, 'all' | 'saved' | 'studio'>)
                          : setPhotoCat(cat.id as Exclude<PhotoCategory, 'all' | 'saved'>)
                      }
                      className={`h-7.5 px-3 rounded-full text-[11.5px] font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#0a84ff] text-white'
                          : 'bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Real Publishing Progress Indicator */}
          {isPublishing && (
            <div className="rounded-2xl p-3.5 bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-2 text-[#0a84ff]">
                  {successDone ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  )}
                  <span>{stageText || 'Publishing...'}</span>
                </span>
                <span className="tabular-nums text-slate-600 dark:text-slate-300">{progress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-sky-200/70 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#0a84ff] to-sky-400 transition-all duration-300"
                  style={{ width: `${Math.max(5, progress)}%` }}
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="text-xs font-medium text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
              {errorMsg}
            </p>
          )}

          {/* Footer Submit */}
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={resetAndClose}
              disabled={isPublishing}
              className="h-10 px-4 rounded-full bg-slate-100 dark:bg-white/10 text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPublishing || !selectedFile}
              className="h-10 px-5 rounded-full bg-[#0a84ff] hover:bg-[#1a8fff] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Publishing...</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>Publish to {mode === 'song' ? 'Song Lab' : 'Photo Lab'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
