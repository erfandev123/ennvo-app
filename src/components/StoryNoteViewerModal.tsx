import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { X, Send, Trash2, Edit3, MessageCircle, Sparkles, Plus, Pause, Play } from "lucide-react";
import { useAppStore } from "../store";
import { createFloatingEmojiSpec, FloatingEmojiSpec } from "../utils/pcUiUtils";

interface StoryNoteViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  noteUser: {
    id: string;
    name: string;
    avatar: string;
    username?: string;
    statusNote: string;
    timestamp?: number;
  } | null;
  currentUserId?: string;
  onReply?: (targetUserId: string, messageText: string, noteText: string) => Promise<void>;
  onSendReaction?: (targetUserId: string, emoji: string, noteText: string) => Promise<void>;
  onDeleteMyNote?: () => void;
  onEditMyNote?: () => void;
  onNewNote?: () => void;
  onEditNote?: () => void;
}

const QUICK_EMOJIS = ["❤️", "😂", "🔥", "👏", "😮", "😢", "😍", "🎉"];

export default function StoryNoteViewerModal({
  isOpen,
  onClose,
  noteUser,
  currentUserId,
  onReply,
  onSendReaction,
  onDeleteMyNote,
  onEditMyNote,
  onNewNote,
  onEditNote,
}: StoryNoteViewerModalProps) {
  const [replyText, setReplyText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [showToast, setShowToast] = useState<string | null>(null);
  const [floatingEmojis, setFloatingEmojis] = useState<FloatingEmojiSpec[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const progressIntervalRef = useRef<any>(null);
  const emojiSeedRef = useRef(0);

  const setIsBottomNavHidden = useAppStore((state) => state.setIsBottomNavHidden);

  const isMe = currentUserId && noteUser && currentUserId === noteUser.id;

  // Hide mobile bottom navigation completely while viewing note
  useEffect(() => {
    if (isOpen) {
      setIsBottomNavHidden(true);
      return () => {
        setIsBottomNavHidden(false);
      };
    }
  }, [isOpen, setIsBottomNavHidden]);

  // Escape key closes modal cleanly and Space toggles pause when not typing
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === " ") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") {
          e.preventDefault();
          setIsPaused((p) => !p);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  // Auto-progress bar (Story style: 7 seconds total)
  useEffect(() => {
    if (!isOpen || !noteUser) {
      setProgress(0);
      return;
    }

    setProgress(0);
    const DURATION = 7000;
    const STEP = 50;

    progressIntervalRef.current = setInterval(() => {
      if (isPaused) return;
      setProgress((prev) => {
        const next = prev + (STEP / DURATION) * 100;
        if (next >= 100) {
          clearInterval(progressIntervalRef.current);
          onClose();
          return 100;
        }
        return next;
      });
    }, STEP);

    return () => {
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
    };
  }, [isOpen, noteUser, isPaused, onClose]);

  useEffect(() => {
    if (!showToast) return;
    const timer = setTimeout(() => setShowToast(null), 2500);
    return () => clearTimeout(timer);
  }, [showToast]);

  const triggerFloatingEmoji = useCallback((emoji: string) => {
    const newSpecs: FloatingEmojiSpec[] = [];
    for (let i = 0; i < 3; i++) {
      emojiSeedRef.current += 1;
      newSpecs.push(createFloatingEmojiSpec(emoji, emojiSeedRef.current));
    }
    setFloatingEmojis((prev) => [...prev.slice(-15), ...newSpecs]);
    const maxDur = Math.max(...newSpecs.map((s) => s.durationMs));
    setTimeout(() => {
      const ids = new Set(newSpecs.map((s) => s.id));
      setFloatingEmojis((prev) => prev.filter((item) => !ids.has(item.id)));
    }, maxDur + 120);
  }, []);

  const handleSendReaction = async (emoji: string) => {
    if (!noteUser) return;
    triggerFloatingEmoji(emoji);
    if (onSendReaction) {
      try {
        await onSendReaction(noteUser.id, emoji, noteUser.statusNote);
        setShowToast(`Sent ${emoji} to ${noteUser.name}`);
      } catch (e) {
        setShowToast(`Reacted ${emoji}`);
      }
    }
  };

  const handleSendReply = async () => {
    if (!replyText.trim() || !noteUser || isSending) return;
    setIsSending(true);
    try {
      if (onReply) {
        await onReply(noteUser.id, replyText.trim(), noteUser.statusNote);
      }
      setReplyText("");
      setShowToast(`Message sent to ${noteUser.name}`);
      setTimeout(() => {
        onClose();
      }, 900);
    } catch (e) {
      setShowToast("Failed to send reply");
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen || !noteUser) return null;
  if (typeof document === "undefined") return null;

  const modalContent = (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        className="fixed inset-0 z-[99999] flex items-center justify-center bg-black sm:bg-neutral-950/90 sm:backdrop-blur-2xl sm:p-6 text-white select-none overflow-hidden touch-manipulation font-sans [webkit-font-smoothing:antialiased]"
      >
        {/* PC Floating Close Button */}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onClose(); }}
          className="hidden sm:flex fixed top-6 right-6 z-[100000] w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white items-center justify-center transition-colors cursor-pointer"
          title="Close (Esc)"
          aria-label="Close Note"
        >
          <X className="w-5 h-5 stroke-[2]" />
        </button>

        {/* Centered Mobile/PC Card Frame */}
        <div
          onClick={(e) => e.stopPropagation()}
          onTouchStart={() => setIsPaused(true)}
          onTouchEnd={() => setIsPaused(false)}
          onMouseDown={() => setIsPaused(true)}
          onMouseUp={() => setIsPaused(false)}
          className="relative w-full h-full sm:w-[440px] sm:h-[min(calc(100vh-48px),780px)] sm:rounded-[32px] sm:border sm:border-white/15 bg-neutral-950 sm:shadow-[0_24px_64px_rgba(0,0,0,0.45)] flex flex-col justify-between overflow-hidden"
        >
          {/* Ambient Sky Gradient */}
          <div
            className="pointer-events-none absolute top-0 left-0 right-0 h-[320px] bg-gradient-to-b from-sky-500/20 via-blue-600/8 to-transparent z-0"
            aria-hidden="true"
          />

          {/* Smooth 60fps Compositor-Only Floating Emojis Overlay */}
          {floatingEmojis.length > 0 && (
            <div className="pointer-events-none absolute inset-0 z-50 overflow-hidden">
              {floatingEmojis.map((item) => (
                <span
                  key={item.id}
                  className="story-emoji-float absolute bottom-32 text-4xl sm:text-[42px] select-none"
                  style={{
                    left: `${item.xPercent}%`,
                    ["--drift-x" as any]: `${item.driftX}px`,
                    ["--float-duration" as any]: `${item.durationMs}ms`,
                    ["--emoji-scale" as any]: item.scale,
                  }}
                >
                  {item.emoji}
                </span>
              ))}
            </div>
          )}

          {/* Top Progress & Header */}
          <div className="relative z-20">
            <div className="px-3.5 pt-[calc(var(--app-safe-top)+10px)] sm:pt-4 pb-2 flex items-center space-x-1">
              <div className="h-[3px] flex-1 bg-white/20 rounded-full overflow-hidden">
                <div
                  className="h-full bg-white transition-[width] duration-75 ease-linear rounded-full"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <div className="px-4 py-1.5 flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="p-[1.5px] rounded-full bg-gradient-to-tr from-sky-400 via-[#0a84ff] to-indigo-500">
                  <img
                    src={noteUser.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(noteUser.name)}&background=random`}
                    alt={noteUser.name}
                    className="w-9 h-9 rounded-full object-cover border border-black/40"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="flex flex-col">
                  <div className="flex items-center space-x-1.5">
                    <span className="font-medium text-[14.5px] text-white tracking-tight leading-tight">
                      {noteUser.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-sky-500/25 text-sky-300 text-[10px] font-medium uppercase tracking-wider">
                      Note
                    </span>
                  </div>
                  <span className="text-[11px] font-normal text-neutral-400">
                    {isMe ? "Your note · Active for 24h" : "Active today"}
                  </span>
                </div>
              </div>

              <div className="flex items-center space-x-1.5">
                <button
                  type="button"
                  onClick={() => setIsPaused((p) => !p)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 transition-all flex items-center justify-center text-white cursor-pointer border-0"
                  title={isPaused ? "Resume (Space)" : "Pause (Space)"}
                  aria-label={isPaused ? "Resume Note" : "Pause Note"}
                >
                  {isPaused ? <Play className="w-4 h-4 fill-white" /> : <Pause className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 transition-all flex items-center justify-center text-white cursor-pointer border-0"
                  title="Close"
                  aria-label="Close Note"
                >
                  <X className="w-4.5 h-4.5" strokeWidth={2} />
                </button>
              </div>
            </div>
          </div>

          {/* Center Stage: Sleek Highlight Text / Status Note Card */}
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-4">
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.94, opacity: 0, y: 12 }}
              transition={{ type: "spring", damping: 26, stiffness: 320 }}
              className="flex flex-col items-center max-w-sm w-full"
            >
              {/* Frosted Glass Note Card */}
              <div className="w-full bg-white/12 backdrop-blur-2xl border border-white/20 rounded-[28px] p-6 sm:p-7 shadow-[0_18px_48px_rgba(0,0,0,0.35)] flex flex-col items-center text-center relative overflow-hidden">
                <div className="absolute top-3.5 right-4 opacity-30">
                  <Sparkles className="w-4.5 h-4.5 text-sky-300" />
                </div>

                <p className="text-[20px] sm:text-[22px] font-normal text-white leading-relaxed tracking-tight break-words whitespace-pre-wrap max-w-full">
                  “{noteUser.statusNote}”
                </p>

                <div className="mt-4 pt-3 border-t border-white/10 w-full flex items-center justify-center space-x-1.5 text-neutral-300 text-[12px] font-normal">
                  <MessageCircle className="w-3.5 h-3.5 text-sky-400" />
                  <span>Status Note</span>
                </div>
              </div>

              {/* Thought Dots */}
              <div className="flex flex-col items-center space-y-1.5 my-3 pointer-events-none">
                <div className="w-3 h-3 rounded-full bg-white/75 backdrop-blur-md" />
                <div className="w-2 h-2 rounded-full bg-white/55 backdrop-blur-md" />
              </div>

              {/* Profile Avatar & Name */}
              <div className="flex flex-col items-center mt-0.5">
                <div className="p-0.5 rounded-full bg-gradient-to-tr from-sky-400 via-[#0a84ff] to-indigo-500 shadow-lg">
                  <img
                    src={noteUser.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(noteUser.name)}&background=random`}
                    alt={noteUser.name}
                    className="w-18 h-18 rounded-full object-cover border-2 border-neutral-950"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <span className="mt-2 font-medium text-white text-[14.5px] tracking-tight">
                  {noteUser.name}
                </span>
              </div>
            </motion.div>
          </div>

          {/* Bottom Interaction Bar */}
          <div className="relative z-20 px-4 pt-2 pb-[max(var(--app-safe-bottom),16px)] flex flex-col space-y-3 bg-gradient-to-t from-black via-black/80 to-transparent">
            <AnimatePresence>
              {showToast && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="self-center px-4 py-1.5 rounded-full bg-[#0a84ff]/90 text-white text-[12px] font-normal shadow-md backdrop-blur-md"
                >
                  {showToast}
                </motion.div>
              )}
            </AnimatePresence>

            {isMe ? (
              <div className="flex flex-col items-center space-y-2 w-full max-w-xs mx-auto py-1">
                <div className="flex items-center justify-center space-x-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      if (onNewNote) onNewNote();
                      else onEditMyNote?.();
                    }}
                    className="w-11 h-11 rounded-full bg-gradient-to-tr from-sky-400 to-[#0a84ff] hover:brightness-105 text-white transition-all flex items-center justify-center cursor-pointer shadow-lg border border-white/20"
                    title="New note"
                  >
                    <Plus className="w-5.5 h-5.5" strokeWidth={2.2} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      if (onEditNote) onEditNote();
                      else onEditMyNote?.();
                    }}
                    className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white transition-all flex items-center justify-center cursor-pointer border border-white/20 shadow-md"
                    title="Edit note"
                  >
                    <Edit3 className="w-4.5 h-4.5" strokeWidth={2} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onDeleteMyNote?.();
                      onClose();
                    }}
                    className="w-11 h-11 rounded-full bg-red-500/20 hover:bg-red-500/30 text-red-300 transition-all flex items-center justify-center cursor-pointer border border-red-500/30 shadow-md"
                    title="Delete note"
                  >
                    <Trash2 className="w-4.5 h-4.5" strokeWidth={2} />
                  </button>
                </div>
                <span className="text-[11.5px] text-neutral-400 font-normal">
                  Tap + to share a new note
                </span>
              </div>
            ) : (
              <div className="flex flex-col space-y-2.5 w-full mx-auto">
                {/* Quick Emojis Bar */}
                <div className="flex items-center justify-around py-1 px-2 bg-white/10 backdrop-blur-xl rounded-full border border-white/15">
                  {QUICK_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => handleSendReaction(emoji)}
                      className="text-[21px] sm:text-[22px] hover:scale-115 active:scale-95 transition-transform p-1 cursor-pointer"
                      title={`React ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                {/* DM Reply Input Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendReply();
                  }}
                  className="flex items-center space-x-2 bg-white/15 backdrop-blur-2xl border border-white/20 rounded-full px-4 py-1.5 focus-within:border-[#0a84ff] focus-within:ring-2 focus-within:ring-[#0a84ff]/30 transition-all"
                >
                  <input
                    type="text"
                    placeholder={`Reply to ${noteUser.name.split(" ")[0]}...`}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onFocus={() => setIsPaused(true)}
                    onBlur={() => setIsPaused(false)}
                    className="flex-1 bg-transparent text-[14px] font-normal text-white placeholder:text-neutral-400 outline-none border-none py-1.5"
                  />
                  <button
                    type="submit"
                    disabled={!replyText.trim() || isSending}
                    className="w-8 h-8 rounded-full bg-[#0a84ff] hover:bg-[#007aff] text-white flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed transition-all border-0 cursor-pointer shrink-0"
                    title="Send reply"
                  >
                    <Send className="w-4 h-4 translate-x-0.5" strokeWidth={2} />
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );

  return createPortal(modalContent, document.body);
}
