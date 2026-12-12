import React from 'react';
import { Play, Sparkles } from 'lucide-react';
import { formatMediaUrl } from '../utils';
import { isStoryReplyAttachment } from '../utils/pcUiUtils';

interface StoryPreviewCardProps {
  replyTo: any;
  isMe: boolean;
  authorLabel?: string;
  compact?: boolean;
  onClick?: () => void;
}

export const StoryPreviewCard: React.FC<StoryPreviewCardProps> = React.memo(({
  replyTo,
  isMe,
  authorLabel,
  compact = false,
  onClick,
}) => {
  if (!isStoryReplyAttachment(replyTo)) return null;

  const isStatusNote = replyTo.type === 'status_note';
  const rawMedia = replyTo.mediaUrl ? formatMediaUrl(replyTo.mediaUrl) : '';
  const isVideo =
    replyTo.mediaType === 'video' ||
    (typeof rawMedia === 'string' &&
      /\.(mp4|webm|mov|m4v|ogg|3gp)($|#|\?)/i.test(rawMedia));
  const hasVisualMedia = Boolean(rawMedia) && !isStatusNote;

  const label = isStatusNote
    ? 'Replied to note'
    : authorLabel
      ? `Replied to ${authorLabel}'s story`
      : 'Replied to story';

  return (
    <div
      onClick={onClick}
      className={`mb-1.5 flex flex-col ${isMe ? 'items-end' : 'items-start'} select-none ${
        onClick ? 'cursor-pointer' : ''
      }`}
    >
      <span className="text-[10.5px] font-normal text-neutral-500 dark:text-neutral-400 mb-1 px-0.5 tracking-tight">
        {label}
      </span>

      <div
        className={`group/story-card rounded-2xl overflow-hidden border border-neutral-200/85 dark:border-white/15 bg-white/95 dark:bg-neutral-900/90 shadow-xs transition-opacity hover:opacity-95 ${
          compact ? 'max-w-[168px]' : 'max-w-[196px]'
        }`}
      >
        {hasVisualMedia ? (
          <div
            className={`relative overflow-hidden bg-neutral-900 ${
              compact ? 'w-[104px] h-[138px]' : 'w-[120px] h-[160px]'
            }`}
          >
            {isVideo ? (
              <>
                <video
                  src={`${rawMedia}#t=0.001`}
                  className="w-full h-full object-cover pointer-events-none"
                  preload="metadata"
                  muted
                  playsInline
                />
                <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center">
                  <Play className="w-2.5 h-2.5 text-white fill-white translate-x-[0.5px]" />
                </div>
              </>
            ) : (
              <img
                src={rawMedia}
                alt="Story preview"
                className="w-full h-full object-cover"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            )}
            <div className="absolute inset-x-0 bottom-0 px-2 py-1.5 bg-gradient-to-t from-black/75 via-black/35 to-transparent">
              <p className="text-[10.5px] font-normal text-white/95 line-clamp-2 leading-tight">
                {replyTo.content && replyTo.content !== 'Story context' && replyTo.content !== 'Replied to story'
                  ? replyTo.content
                  : 'Story'}
              </p>
            </div>
          </div>
        ) : (
          <div className="px-3 py-2.5 bg-gradient-to-br from-sky-500/10 via-blue-500/10 to-indigo-500/10 dark:from-sky-500/20 dark:to-blue-600/15 min-w-[132px]">
            <div className="flex items-center space-x-1 text-[10px] font-normal text-[#0a84ff] mb-1">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>{isStatusNote ? 'Status Note' : 'Story'}</span>
            </div>
            <p className="text-[12px] font-normal text-neutral-800 dark:text-neutral-100 line-clamp-3 leading-snug">
              {replyTo.content || 'Story'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
});

StoryPreviewCard.displayName = 'StoryPreviewCard';
