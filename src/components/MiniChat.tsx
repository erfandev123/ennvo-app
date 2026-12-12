import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  X, 
  Send, 
  Image as ImageIcon, 
  Phone, 
  Video, 
  Minimize2, 
  Maximize2, 
  ExternalLink, 
  Mic, 
  Trash2, 
  Check, 
  CheckCheck, 
  Play, 
  Pause,
  Smile
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore } from '../store';
import { StoryPreviewCard } from './StoryPreviewCard';
import { StickerPickerModal } from './StickerPickerModal';
import { isStoryReplyAttachment } from '../utils/pcUiUtils';
import { 
  sendMessage, 
  subscribeMessages, 
  createConversation, 
  markConversationRead, 
  compressChatImageBase64,
  createClientMessageId
} from '../services/chatService';
import { subscribePresence, setTyping, subscribeTyping } from '../services/presenceService';
import { initiateCall } from '../services/callService';
import { Message } from '../types';
import { formatTime } from '../utils';
import { playMessageSentSound } from '../services/soundService';
import { VerifiedBadge } from './VerifiedBadge';
import { useShallow } from 'zustand/react/shallow';

export default function MiniChat() {
  const { 
    miniChatUser, 
    setMiniChatUser, 
    currentUser, 
    pushPage, 
    setActiveChat, 
    setActiveCallState,
    setViewingUser 
  } = useAppStore(useShallow((s: any) => ({ miniChatUser: s.miniChatUser, setMiniChatUser: s.setMiniChatUser, currentUser: s.currentUser, pushPage: s.pushPage, setActiveChat: s.setActiveChat, setActiveCallState: s.setActiveCallState, setViewingUser: s.setViewingUser })));

  const [messages, setMessages] = useState<Message[]>([]);
  const [optimisticMessages, setOptimisticMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [isOnline, setIsOnline] = useState(false);
  const [lastSeen, setLastSeen] = useState<number>(0);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [showStickerModal, setShowStickerModal] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<any>(null);
  const recordingIntervalRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOptimisticMessages([]);
    if (miniChatUser && currentUser) {
      const initChat = async () => {
        try {
          const id = await createConversation(
            [currentUser.uid, miniChatUser.uid],
            {
              [currentUser.uid]: { name: currentUser.name, avatar: currentUser.avatar },
              [miniChatUser.uid]: { name: miniChatUser.name, avatar: miniChatUser.avatar }
            }
          );
          setConversationId(id);
        } catch (e) {
          console.error('Failed to init mini chat conversation:', e);
        }
      };
      initChat();
      
      const unsubPresence = subscribePresence(miniChatUser.uid, (data) => {
        setIsOnline(data.isOnline);
        setLastSeen(data.lastSeen);
      });
      return () => unsubPresence();
    } else {
      setConversationId(null);
      setMessages([]);
    }
  }, [miniChatUser, currentUser?.uid]);

  useEffect(() => {
    if (conversationId && currentUser) {
      const unsubMsgs = subscribeMessages(conversationId, (msgs) => {
        setMessages(msgs);
        const committedIds = new Set(msgs.map((m: any) => m.clientMessageId).filter(Boolean));
        setOptimisticMessages((prev) =>
          prev.filter((opt: any) => !opt.clientMessageId || !committedIds.has(opt.clientMessageId))
        );
        markConversationRead(conversationId, currentUser.uid);
      }, 20, currentUser.uid);
      const unsubTyping = subscribeTyping(conversationId, (users) => {
        setTypingUsers(users.filter(uid => uid !== currentUser.uid));
      });
      return () => { 
        unsubMsgs(); 
        unsubTyping(); 
      };
    }
  }, [conversationId, currentUser?.uid]);

  const displayMessages = useMemo(() => {
    const committedIds = new Set(messages.map((m: any) => m.clientMessageId).filter(Boolean));
    const pending = optimisticMessages.filter(
      (opt: any) => !opt.clientMessageId || !committedIds.has(opt.clientMessageId)
    );
    return [...messages, ...pending];
  }, [messages, optimisticMessages]);

  useEffect(() => {
    if (!isMinimized && messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [displayMessages, isMinimized, typingUsers]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
    if (!isTyping && conversationId && currentUser) {
      setIsTyping(true);
      setTyping(conversationId, currentUser.uid, true);
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      if (conversationId && currentUser) setTyping(conversationId, currentUser.uid, false);
    }, 2000);
  };

  const handleStartCall = async (type: 'audio' | 'video') => {
    if (!currentUser || !miniChatUser) return;
    try {
      const { callId } = await initiateCall(
        { uid: currentUser.uid, name: currentUser.name, avatar: currentUser.avatar },
        { uid: miniChatUser.uid, name: miniChatUser.name, avatar: miniChatUser.avatar },
        type,
        () => {},
        () => {}
      );
      setActiveCallState({
        callId,
        otherUid: miniChatUser.uid,
        otherName: miniChatUser.name,
        otherAvatar: miniChatUser.avatar,
        type,
        status: 'ringing',
        isCaller: true
      });
    } catch (err) {
      console.error('Failed to initiate call:', err);
    }
  };

  const startRecording = () => {
    setIsRecording(true);
    setRecordingDuration(0);
    recordingIntervalRef.current = setInterval(() => {
      setRecordingDuration(prev => prev + 1);
    }, 1000);
  };

  const cancelRecording = () => {
    setIsRecording(false);
    clearInterval(recordingIntervalRef.current);
    setRecordingDuration(0);
  };

  const finishRecording = async () => {
    setIsRecording(false);
    clearInterval(recordingIntervalRef.current);
    if (!conversationId || !currentUser) return;
    const dur = recordingDuration;
    setRecordingDuration(0);
    playMessageSentSound();
    const clientMessageId = createClientMessageId(currentUser.uid);
    setOptimisticMessages((prev) => [
      ...prev,
      {
        id: `opt-${clientMessageId}`,
        clientMessageId,
        senderId: currentUser.uid,
        type: 'voice',
        content: `Voice message (${dur}s)`,
        duration: dur,
        createdAt: Date.now(),
        status: 'sent',
      } as any,
    ]);
    try {
      await sendMessage(
        conversationId, 
        currentUser.uid, 
        'voice', 
        `Voice message (${dur}s)`, 
        undefined, 
        undefined, 
        undefined,
        { duration: dur, clientMessageId }
      );
    } catch (err) {
      console.error('Failed to send voice:', err);
      setOptimisticMessages((prev) => prev.filter((m: any) => m.clientMessageId !== clientMessageId));
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !conversationId || !currentUser) return;
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const rawBase64 = reader.result as string;
        const compressed = await compressChatImageBase64(rawBase64);
        playMessageSentSound();
        const clientMessageId = createClientMessageId(currentUser.uid);
        setOptimisticMessages((prev) => [
          ...prev,
          {
            id: `opt-${clientMessageId}`,
            clientMessageId,
            senderId: currentUser.uid,
            type: 'image',
            content: 'Photo',
            mediaUrl: compressed,
            createdAt: Date.now(),
            status: 'sent',
          } as any,
        ]);
        await sendMessage(conversationId, currentUser.uid, 'image', 'Photo', compressed, undefined, undefined, {
          clientMessageId,
        });
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Failed to send image in mini chat:', err);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSendSticker = async (stickerUrl: string, stickerType?: 'image' | 'video' | 'animated') => {
    if (!conversationId || !currentUser) return;
    playMessageSentSound();
    const clientMessageId = createClientMessageId(currentUser.uid);
    setOptimisticMessages((prev) => [
      ...prev,
      {
        id: `opt-${clientMessageId}`,
        clientMessageId,
        senderId: currentUser.uid,
        type: 'sticker',
        content: 'Sticker',
        stickerUrl,
        mediaUrl: stickerUrl,
        stickerType: stickerType || 'image',
        createdAt: Date.now(),
        status: 'sent',
      } as any,
    ]);
    try {
      await sendMessage(conversationId, currentUser.uid, 'sticker', 'Sticker', stickerUrl, undefined, undefined, {
        clientMessageId,
      });
    } catch (err) {
      console.error('Failed to send sticker in mini chat:', err);
      setOptimisticMessages((prev) => prev.filter((m: any) => m.clientMessageId !== clientMessageId));
    }
  };

  const handleSend = async () => {
    if (!inputText.trim() || !conversationId || !currentUser) return;
    playMessageSentSound();
    const text = inputText.trim();
    const clientMessageId = createClientMessageId(currentUser.uid);
    setInputText('');
    setIsTyping(false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    setTyping(conversationId, currentUser.uid, false);

    setOptimisticMessages((prev) => [
      ...prev,
      {
        id: `opt-${clientMessageId}`,
        clientMessageId,
        senderId: currentUser.uid,
        type: 'text',
        content: text,
        createdAt: Date.now(),
        status: 'sent',
      } as any,
    ]);

    try {
      await sendMessage(conversationId, currentUser.uid, 'text', text, undefined, undefined, undefined, {
        clientMessageId,
      });
    } catch (err) {
      console.error('Failed to send message:', err);
      setOptimisticMessages((prev) => prev.filter((m: any) => m.clientMessageId !== clientMessageId));
    }
  };

  if (!miniChatUser) return null;

  if (isMinimized) {
    return (
      <AnimatePresence>
        <motion.div
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.85, opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed bottom-24 sm:bottom-10 right-5 sm:right-8 z-[120] select-none"
        >
          <div className="relative group">
            <button
              type="button"
              onClick={() => setIsMinimized(false)}
              className="w-13 h-13 rounded-full border-2 border-white bg-white flex items-center justify-center relative cursor-pointer overflow-hidden shadow-[0_6px_20px_rgba(15,23,42,0.14)]"
              title={`Chat with ${miniChatUser.name}`}
            >
              <img
                src={miniChatUser.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(miniChatUser.name)}&background=random`}
                className="w-full h-full object-cover rounded-full"
                alt={miniChatUser.name}
                referrerPolicy="no-referrer"
              />
            </button>

            <div className={`absolute bottom-0.5 right-0.5 w-3 h-3 rounded-full border-2 border-white ${
              isOnline ? 'bg-sky-500' : 'bg-neutral-400'
            }`} />

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMiniChatUser(null);
              }}
              title="Close Chat"
              className="absolute -top-1 -left-1 w-5 h-5 bg-neutral-900/80 hover:bg-neutral-900 text-white rounded-full flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <>
      <AnimatePresence>
        <motion.div 
          initial={{ y: 24, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 24, opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          data-testid="floating-square-mini-chat"
          className="chat-view-container fixed bottom-20 sm:bottom-6 right-5 sm:right-8 w-[calc(100%-40px)] sm:w-[360px] h-[380px] bg-white rounded-xl shadow-[0_12px_36px_rgba(15,23,42,0.14)] border border-neutral-200/90 z-[120] flex flex-col overflow-hidden font-sans select-none"
        >
          {/* Real Chat Wallpaper Layer matching Messages.tsx */}
          <img
            src="/chat-background.jpg"
            alt=""
            loading="eager"
            className="absolute inset-0 w-full h-full object-cover object-top pointer-events-none z-0 opacity-95"
          />

          {/* Real Chat Header */}
          <div 
            className="relative z-20 px-3 py-2 bg-white/85 backdrop-blur-md border-b border-neutral-200/70 flex items-center justify-between cursor-pointer select-none"
            onClick={() => setIsMinimized(!isMinimized)}
          >
            <div className="flex items-center space-x-2.5 min-w-0">
              <div 
                className="relative shrink-0 cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  setViewingUser({ uid: miniChatUser.uid, name: miniChatUser.name, avatar: miniChatUser.avatar });
                  pushPage('profile');
                }}
              >
                <img 
                  src={miniChatUser.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(miniChatUser.name)}&background=random`} 
                  className="w-8.5 h-8.5 rounded-full object-cover border border-white/80" 
                  alt={miniChatUser.name} 
                  referrerPolicy="no-referrer"
                />
                {isOnline && (
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white bg-emerald-500" />
                )}
              </div>

              <div className="truncate">
                <div className="flex items-center space-x-1 truncate">
                  <h4 className="font-medium text-[13.5px] text-neutral-900 truncate">
                    {miniChatUser.name}
                  </h4>
                  {miniChatUser.isVerified && <VerifiedBadge className="w-3 h-3" />}
                </div>
                <p className="text-[10.5px] font-normal leading-none mt-0.5 truncate">
                  {typingUsers.length > 0 ? (
                    <span className="text-sky-600">typing...</span>
                  ) : isOnline ? (
                    <span className="text-emerald-600">Active now</span>
                  ) : (
                    <span className="text-neutral-500">
                      {lastSeen ? `Active ${formatTime({ toMillis: () => lastSeen } as any)}` : 'Tap profile'}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-0.5 shrink-0 text-neutral-700">
              <button 
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleStartCall('audio');
                }}
                title="Voice Call"
                className="w-7.5 h-7.5 hover:bg-black/5 rounded-full transition-colors cursor-pointer flex items-center justify-center hover:text-[#0a84ff]"
              >
                <Phone className="w-3.5 h-3.5" strokeWidth={2} />
              </button>

              <button 
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleStartCall('video');
                }}
                title="Video Call"
                className="w-7.5 h-7.5 hover:bg-black/5 rounded-full transition-colors cursor-pointer flex items-center justify-center hover:text-[#0a84ff]"
              >
                <Video className="w-3.5 h-3.5" strokeWidth={2} />
              </button>

              <button 
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveChat(conversationId);
                  pushPage('messages');
                  setMiniChatUser(null);
                }}
                title="Open full conversation"
                className="w-7.5 h-7.5 hover:bg-black/5 rounded-full transition-colors cursor-pointer flex items-center justify-center hover:text-[#0a84ff]"
              >
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={2} />
              </button>

              <button 
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsMinimized(!isMinimized);
                }} 
                title="Minimize"
                className="w-7.5 h-7.5 hover:bg-black/5 rounded-full transition-colors cursor-pointer flex items-center justify-center"
              >
                {isMinimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
              </button>

              <button 
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMiniChatUser(null);
                }} 
                title="Close"
                className="w-7.5 h-7.5 hover:bg-black/5 rounded-full transition-colors cursor-pointer flex items-center justify-center text-neutral-500 hover:text-neutral-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Real Chat Message Canvas */}
          <div 
            ref={messagesContainerRef}
            className="relative z-10 flex-1 overflow-y-auto px-3 py-3 space-y-2 no-scrollbar"
          >
            {/* Compact Profile Hero Header matching Messages.tsx */}
            <div className="flex flex-col items-center justify-center pt-1 pb-3 text-center">
              <img 
                src={miniChatUser.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(miniChatUser.name)}&background=random`} 
                alt={miniChatUser.name} 
                onClick={() => {
                  setViewingUser({ uid: miniChatUser.uid, name: miniChatUser.name, avatar: miniChatUser.avatar });
                  pushPage('profile');
                }}
                className="w-13 h-13 rounded-full object-cover border-2 border-white shadow-sm mb-1.5 cursor-pointer"
                referrerPolicy="no-referrer"
              />
              <h4 className="font-normal text-[14px] text-neutral-900">{miniChatUser.name}</h4>
              <button
                type="button"
                onClick={() => {
                  setViewingUser({ uid: miniChatUser.uid, name: miniChatUser.name, avatar: miniChatUser.avatar });
                  pushPage('profile');
                }}
                className="mt-1.5 bg-black/5 hover:bg-black/10 text-neutral-900 font-normal px-3 py-1 rounded-lg transition-colors text-[11px] cursor-pointer"
              >
                View Profile
              </button>
            </div>

            {displayMessages.map((msg, idx) => {
              const isMe = msg.senderId === currentUser?.uid;
              const isLastMsg = idx === displayMessages.length - 1;
              const isSticker = msg.type === 'sticker' || Boolean((msg as any).stickerUrl);
              const stickerSrc = (msg as any).stickerUrl || msg.mediaUrl;

              return (
                <div 
                  key={msg.id || idx} 
                  className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                >
                  {isStoryReplyAttachment((msg as any).replyTo) && (
                    <StoryPreviewCard
                      replyTo={(msg as any).replyTo}
                      isMe={isMe}
                      authorLabel={(msg as any).replyTo?.authorName}
                      compact
                    />
                  )}

                  {isSticker && stickerSrc ? (
                    <img
                      src={stickerSrc}
                      alt="Sticker"
                      className="w-20 h-20 object-contain select-none"
                      loading="lazy"
                    />
                  ) : (
                    <div 
                      className={`max-w-[82%] px-3 py-1.5 text-[13px] font-normal leading-relaxed break-words shadow-none ${
                        isMe 
                          ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white rounded-[18px] rounded-br-sm' 
                          : 'bg-[#F2F4F7] text-neutral-900 rounded-[18px] rounded-bl-sm'
                      }`}
                    >
                      {msg.type === 'voice' ? (
                        <div className="flex items-center space-x-2 py-0.5 min-w-[125px]">
                          <button 
                            type="button"
                            onClick={() => setPlayingVoiceId(playingVoiceId === msg.id ? null : (msg.id || 'voice'))}
                            className={`p-1.5 rounded-full shrink-0 ${isMe ? 'bg-white/20 text-white' : 'bg-sky-50 text-[#0a84ff]'}`}
                          >
                            {playingVoiceId === msg.id ? (
                              <Pause className="w-3 h-3 fill-current" />
                            ) : (
                              <Play className="w-3 h-3 fill-current ml-0.5" />
                            )}
                          </button>
                          <div className="flex-1 flex flex-col justify-center">
                            <div className={`h-1.5 rounded-full overflow-hidden ${isMe ? 'bg-white/30' : 'bg-neutral-300'}`}>
                              <div className={`h-full ${playingVoiceId === msg.id ? 'w-2/3 animate-pulse' : 'w-1/3'} ${isMe ? 'bg-white' : 'bg-[#0a84ff]'}`} />
                            </div>
                            <span className={`text-[9.5px] mt-0.5 ${isMe ? 'text-sky-100' : 'text-neutral-500'}`}>
                              0:{(msg as any).replyTo?.duration || (msg as any).duration || '04'}s
                            </span>
                          </div>
                        </div>
                      ) : msg.mediaUrl ? (
                        <div className="rounded-xl overflow-hidden my-0.5">
                          <img 
                            src={msg.mediaUrl} 
                            alt="attachment" 
                            className="max-w-full max-h-[140px] object-cover rounded-lg" 
                          />
                          {msg.content && msg.content !== 'Photo' && (
                            <p className="mt-1 text-[12.5px] font-normal">{msg.content}</p>
                          )}
                        </div>
                      ) : (
                        <span>{msg.content}</span>
                      )}
                    </div>
                  )}

                  {isMe && isLastMsg && (
                    <div className="flex items-center space-x-1 mt-0.5 mr-1 text-[10px] text-neutral-500">
                      {msg.status === 'seen' ? (
                        <>
                          <CheckCheck className="w-3 h-3 text-[#0a84ff]" />
                          <span>Seen</span>
                        </>
                      ) : msg.status === 'delivered' ? (
                        <>
                          <CheckCheck className="w-3 h-3 text-neutral-400" />
                          <span>Delivered</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3 h-3 text-neutral-400" />
                          <span>Sent</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {typingUsers.length > 0 && (
              <div className="flex justify-start">
                <div className="bg-[#F2F4F7] rounded-[18px] rounded-bl-sm px-3 py-2 flex items-center space-x-1">
                  <span className="w-1.5 h-1.5 bg-neutral-400 rounded-full animate-bounce" />
                  <span className="w-1.5 h-1.5 bg-neutral-400 rounded-full animate-bounce" style={{ animationDelay: '0.15s' }} />
                  <span className="w-1.5 h-1.5 bg-neutral-400 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }} />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Footer matching Messages.tsx (#f0f2f5 pill) */}
          <div className="relative z-20 px-2.5 py-2 bg-white/85 backdrop-blur-md border-t border-neutral-200/70 flex items-center space-x-1.5">
            <input 
              type="file" 
              ref={fileInputRef} 
              accept="image/*" 
              className="hidden" 
              onChange={handleImageSelect} 
            />

            {isRecording ? (
              <div className="w-full flex items-center justify-between px-2 py-1">
                <div className="flex items-center space-x-2 text-rose-500 animate-pulse">
                  <Mic className="w-4 h-4" />
                  <span className="font-normal text-xs">
                    0:{recordingDuration.toString().padStart(2, '0')}
                  </span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <button 
                    type="button"
                    onClick={cancelRecording} 
                    className="p-1.5 text-neutral-500 hover:text-rose-500 rounded-full transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button 
                    type="button"
                    onClick={finishRecording} 
                    className="px-3 py-1 bg-[#0a84ff] text-white rounded-full text-xs font-normal cursor-pointer"
                  >
                    Send
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button 
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Send photo"
                  className="w-8 h-8 rounded-full bg-sky-500/10 hover:bg-sky-500/15 text-[#0a84ff] transition-colors shrink-0 cursor-pointer flex items-center justify-center"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>

                <div className="flex-1 bg-[#f0f2f5] rounded-full flex items-center pl-3 pr-1.5 py-1 border border-neutral-200/70 focus-within:border-[#0a84ff] transition-colors min-w-0">
                  <input 
                    type="text" 
                    placeholder="Message..." 
                    value={inputText}
                    onChange={handleInputChange}
                    onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                    className="w-full bg-transparent outline-none text-[12.5px] font-normal text-neutral-900 placeholder-neutral-500 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setShowStickerModal(true)}
                    title="Stickers"
                    className="p-1 text-neutral-500 hover:text-[#0a84ff] transition-colors cursor-pointer shrink-0"
                  >
                    <Smile className="w-4 h-4" />
                  </button>
                </div>

                {inputText.trim() ? (
                  <button 
                    type="button"
                    onClick={handleSend}
                    className="w-8 h-8 rounded-full bg-[#0a84ff] hover:bg-[#0077e6] text-white transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button 
                    type="button"
                    onMouseDown={startRecording}
                    title="Hold to record voice"
                    className="w-8 h-8 rounded-full bg-sky-500/10 hover:bg-sky-500/15 text-[#0a84ff] transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                )}
              </>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      <StickerPickerModal
        isOpen={showStickerModal}
        onClose={() => setShowStickerModal(false)}
        onSelectSticker={(url, stkType) => handleSendSticker(url, stkType)}
        currentUser={currentUser}
      />
    </>
  );
}
