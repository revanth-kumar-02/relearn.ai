import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { sendChatMessageStreaming, type LunaAttachment } from '../../services/ai/chatbotService';
import { useAuth } from '../../contexts/AuthContext';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { normalizeMarkdown, markdownTableComponents } from '../../utils/markdownUtils';
import { useData } from '../../contexts/DataContext';
import { getContentLanguageLabel } from '../../services/api/youtubeService';
import { adminService } from '../../services/api/adminService';
import { RotateCcw, Square, Paperclip, X, FileText, Send } from 'lucide-react';
import LunaWordmark from '../../components/common/LunaWordmark';
import LunaCodeBlock from './LunaCodeBlock';
import type { PlaygroundLanguage } from '../learning/CodePlaygroundModule';

interface StoredAttachmentMeta {
  name: string;
  kind: 'image' | 'text';
  previewUrl?: string;
}

type ChatMessage = {
  role: 'user' | 'bot';
  text: string;
  attachments?: StoredAttachmentMeta[];
};

const MAX_STORED_MESSAGES = 40;
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_ATTACHMENTS = 4;
const ACCEPTED_FILE_TYPES =
  'image/png,image/jpeg,image/webp,image/gif,.txt,.md,.py,.js,.jsx,.ts,.tsx,.java,.c,.cpp,.h,.cs,.go,.rs,.sql,.json,.html,.css,.csv,.xml,.yaml,.yml';

function getChatStorageKey(userId?: string): string {
  return `relearn_luna_chat_${userId || 'guest'}`;
}

function loadStoredMessages(userId: string | undefined, welcome: ChatMessage): ChatMessage[] {
  try {
    const raw = localStorage.getItem(getChatStorageKey(userId));
    if (!raw) return [welcome];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [welcome];
    const valid = parsed.filter(
      (m): m is ChatMessage =>
        m && (m.role === 'user' || m.role === 'bot') && typeof m.text === 'string' && m.text.trim().length > 0
    );
    return valid.length > 0 ? valid.slice(-MAX_STORED_MESSAGES) : [welcome];
  } catch {
    return [welcome];
  }
}

interface ChatBotProps {
  isOpen: boolean;
  onClose: () => void;
}

const ChatBot: React.FC<ChatBotProps> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const { contentLanguage, plans, tasks } = useData();
  const navigate = useNavigate();
  const location = useLocation();

  const firstName = user?.name?.trim().split(/\s+/)[0] || '';
  const greetingSalutation = firstName ? `Hey, ${firstName}!` : 'Hey there!';
  const createWelcomeMessage = useCallback(
    (): ChatMessage => ({
      role: 'bot',
      text: `${greetingSalutation} What are we learning today?\n\nTell me what you're working on, and we'll figure it out together.`
    }),
    [greetingSalutation]
  );

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    loadStoredMessages(user?.id, createWelcomeMessage())
  );
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<LunaAttachment[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const streamingIndexRef = useRef<number>(-1);
  const abortControllerRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastUserIdRef = useRef<string | undefined>(user?.id);

  // Reload persisted chat history when the authenticated user changes.
  useEffect(() => {
    if (lastUserIdRef.current !== user?.id) {
      lastUserIdRef.current = user?.id;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      setIsStreaming(false);
      streamingIndexRef.current = -1;
      setMessages(loadStoredMessages(user?.id, createWelcomeMessage()));
    }
  }, [user?.id, createWelcomeMessage]);

  // Persist completed messages to localStorage (strip base64 image data to stay well under quota).
  useEffect(() => {
    if (isStreaming) return;
    try {
      const toStore = messages
        .filter((m) => m.text.trim().length > 0 || (m.attachments && m.attachments.length > 0))
        .slice(-MAX_STORED_MESSAGES)
        .map((m) =>
          m.attachments
            ? {
                ...m,
                attachments: m.attachments.map(({ name, kind }) => ({ name, kind })),
              }
            : m
        );
      if (toStore.length > 0) {
        localStorage.setItem(getChatStorageKey(user?.id), JSON.stringify(toStore));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [messages, isStreaming, user?.id]);

  const handleRunInPlayground = useCallback(
    (code: string, language: PlaygroundLanguage) => {
      onClose();
      navigate('/playground', {
        state: {
          initialCode: code,
          initialLanguage: language,
          nonce: Date.now(),
        },
      });
    },
    [navigate, onClose]
  );

  const markdownComponents = useMemo(
    () => ({
      ...markdownTableComponents,
      pre: ({ children }: React.ComponentPropsWithoutRef<'pre'>) => (
        <LunaCodeBlock onRunInPlayground={handleRunInPlayground}>{children}</LunaCodeBlock>
      ),
    }),
    [handleRunInPlayground]
  );

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleStop = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;

    setUploadError(null);
    const remaining = MAX_ATTACHMENTS - attachments.length;
    if (remaining <= 0) {
      setUploadError(`You can attach up to ${MAX_ATTACHMENTS} files per message.`);
      return;
    }

    const nextItems: LunaAttachment[] = [];
    for (const file of selected.slice(0, remaining)) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setUploadError(`${file.name} is larger than 4 MB.`);
        continue;
      }
      const isImage = file.type.startsWith('image/');
      try {
        const content = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(reader.error || new Error('Read failed'));
          if (isImage) {
            reader.readAsDataURL(file);
          } else {
            reader.readAsText(file);
          }
        });
        nextItems.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          kind: isImage ? 'image' : 'text',
          mimeType: file.type || (isImage ? 'image/png' : 'text/plain'),
          content,
          size: file.size,
        });
      } catch {
        setUploadError(`Could not read ${file.name}.`);
      }
    }

    if (nextItems.length > 0) {
      setAttachments((prev) => [...prev, ...nextItems]);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
    setUploadError(null);
  };

  const handleNewChat = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreaming(false);
    streamingIndexRef.current = -1;
    setInput('');
    setAttachments([]);
    setUploadError(null);
    try {
      localStorage.removeItem(getChatStorageKey(user?.id));
    } catch {
      // Ignore storage errors
    }
    setMessages([createWelcomeMessage()]);
  }, [createWelcomeMessage, user?.id]);

  const sendMessage = useCallback(async () => {
    if ((!input.trim() && attachments.length === 0) || isStreaming) return;

    if (user?.id) {
      adminService.updatePresence(user.id);
    }

    const userMessage = input.trim();
    const sentAttachments = [...attachments];
    const displayAttachments: StoredAttachmentMeta[] = sentAttachments.map((a) => ({
      name: a.name,
      kind: a.kind,
      previewUrl: a.kind === 'image' ? a.content : undefined,
    }));
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setInput('');
    setAttachments([]);
    setUploadError(null);
    setIsStreaming(true);

    setMessages(prev => {
      const updated = [
        ...prev,
        {
          role: 'user' as const,
          text: userMessage,
          ...(displayAttachments.length > 0 ? { attachments: displayAttachments } : {}),
        },
        { role: 'bot' as const, text: '' },
      ];
      streamingIndexRef.current = updated.length - 1;
      return updated;
    });

    try {
      const history = messages.slice(1).map(m => ({
        role: m.role === 'user' ? 'user' as const : 'model' as const,
        parts: [{ text: m.text }]
      }));

      const planMatch = /\/(?:plan|plans|learn|workspace)\/([^/?#]+)/i.exec(location.pathname);
      const activePlan =
        (planMatch ? plans.find((p) => p.id === planMatch[1]) : undefined) ||
        plans.find((p) => !p.isArchived);
      const activeTask = activePlan
        ? tasks.find((t) => t.planId === activePlan.id && t.status !== 'Completed')
        : undefined;

      const contextLines: string[] = [];
      if (user) {
        if (user.name) contextLines.push(`Name: ${user.name}`);
        if (user.academicLevel) contextLines.push(`Level: ${user.academicLevel}`);
        if (user.learningGoals?.length) contextLines.push(`Goals: ${user.learningGoals.join(', ')}`);
        if (user.strongSubjects?.length) contextLines.push(`Strong Subjects: ${user.strongSubjects.join(', ')}`);
        if (user.weakSubjects?.length) contextLines.push(`Weak Subjects: ${user.weakSubjects.join(', ')}`);
        if (user.preferredStudyTime) contextLines.push(`Preferred Study Time: ${user.preferredStudyTime}`);
      }
      if (activePlan) {
        contextLines.push(
          `Active Learning Plan: ${activePlan.title} (${activePlan.subject}, ${activePlan.difficulty || 'General'}, ${activePlan.progress}% complete)`
        );
      }
      if (activeTask) {
        contextLines.push(`Current Lesson: ${activeTask.title} (${activeTask.type})`);
      }
      const userContext = contextLines.length > 0 ? contextLines.join('\n') : undefined;

      const lang = getContentLanguageLabel(contentLanguage);

      await sendChatMessageStreaming(
        userMessage,
        history,
        (accumulatedText) => {
          setMessages(prev => {
            const updated = [...prev];
            const idx = streamingIndexRef.current;
            if (idx >= 0 && idx < updated.length) {
              updated[idx] = { ...updated[idx], text: accumulatedText };
            }
            return updated;
          });
        },
        lang,
        userContext,
        undefined,
        controller.signal,
        sentAttachments.length > 0 ? sentAttachments : undefined
      );
    } catch {
      if (!controller.signal.aborted) {
        setMessages(prev => {
          const updated = [...prev];
          const idx = streamingIndexRef.current;
          if (idx >= 0 && idx < updated.length) {
            updated[idx] = { ...updated[idx], text: 'Sorry, I encountered an error. Please try again.' };
          }
          return updated;
        });
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsStreaming(false);
      streamingIndexRef.current = -1;
    }
  }, [attachments, contentLanguage, input, isStreaming, location.pathname, messages, plans, tasks, user]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  return (
    <>
      {/* Backdrop for mobile */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[70] md:hidden animate-fade-in"
          onClick={onClose}
        />
      )}

      {/* Chat Panel */}
      <div
        className={`fixed z-[80] flex flex-col bg-surface-light dark:bg-surface-dark shadow-2xl border-l border-border-light dark:border-border-dark transition-transform duration-500 ease-in-out
          bottom-0 right-0 w-full h-[80vh] rounded-t-3xl md:h-screen md:w-[420px] lg:w-[520px] 2xl:w-[560px] md:rounded-none
          ${isOpen ? 'translate-y-0 md:translate-x-0' : 'translate-y-full md:translate-y-0 md:translate-x-full'}
        `}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-border-light dark:border-border-dark flex items-center justify-between gap-3 bg-surface-light/95 dark:bg-zinc-900/95 backdrop-blur-md text-zinc-900 dark:text-zinc-100 md:rounded-none rounded-t-3xl shrink-0">
          <div className="min-w-0 flex flex-col justify-center">
            <h3 className="flex items-center leading-none text-zinc-900 dark:text-zinc-100">
              <LunaWordmark height={26} />
            </h3>
            <p className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-[0.14em] mt-1 truncate">
              {isStreaming ? (
                <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                  <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                  Typing...
                </span>
              ) : (
                'YOUR LEARNING COMPANION'
              )}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 1 && (
              <button
                type="button"
                onClick={handleNewChat}
                aria-label="Start new chat"
                title="New chat"
                className="p-2 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-900/5 dark:hover:bg-white/10 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50 rounded-full transition-all duration-100"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Luna"
              className="p-2 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-900/5 dark:hover:bg-white/10 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50 rounded-full transition-all duration-100"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 space-y-4 no-scrollbar">
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex min-w-0 ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-fade-in`}
            >
              <div
                className={`min-w-0 overflow-hidden p-3.5 rounded-2xl text-sm ${
                  msg.role === 'user'
                    ? 'max-w-[82%] bg-indigo-600 text-white rounded-tr-none break-words [overflow-wrap:anywhere]'
                    : 'max-w-[90%] bg-gray-100 dark:bg-gray-800 text-text-primary-light dark:text-text-primary-dark rounded-tl-none'
                }`}
              >
                {msg.role === 'bot' ? (
                  msg.text ? (
                    <div className="prose-content min-w-0 max-w-full leading-relaxed markdown-body">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={markdownComponents}
                      >
                        {normalizeMarkdown(msg.text)}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    <div className="flex gap-1 py-1">
                      <div className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-bounce" />
                      <div className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-bounce [animation-delay:0.2s]" />
                      <div className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-bounce [animation-delay:0.4s]" />
                    </div>
                  )
                ) : (
                  <div className="space-y-2">
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {msg.attachments.map((att, idx) =>
                          att.kind === 'image' && att.previewUrl ? (
                            <img
                              key={idx}
                              src={att.previewUrl}
                              alt={att.name}
                              className="max-h-40 rounded-lg border border-white/20 object-cover"
                            />
                          ) : (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/15 text-xs font-medium"
                            >
                              <FileText className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate max-w-[160px]">{att.name}</span>
                            </span>
                          )
                        )}
                      </div>
                    )}
                    {msg.text && <span className="whitespace-pre-wrap">{msg.text}</span>}
                  </div>
                )}
                {isStreaming && i === streamingIndexRef.current && msg.text && (
                  <span className="inline-block w-0.5 h-4 bg-indigo-500 ml-0.5 animate-pulse align-text-bottom" />
                )}
              </div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <form
          onSubmit={handleSend}
          className="p-4 border-t border-border-light dark:border-border-dark bg-surface-light dark:bg-surface-dark shrink-0 space-y-2"
        >
          {uploadError && (
            <p className="text-xs text-rose-500 px-1">{uploadError}</p>
          )}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-lg border border-border-light dark:border-border-dark bg-gray-50 dark:bg-zinc-900 text-xs text-zinc-700 dark:text-zinc-200"
                >
                  {att.kind === 'image' ? (
                    <img
                      src={att.content}
                      alt={att.name}
                      className="w-6 h-6 rounded object-cover"
                    />
                  ) : (
                    <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
                  )}
                  <span className="truncate max-w-[140px]">{att.name}</span>
                  <button
                    type="button"
                    onClick={() => removeAttachment(att.id)}
                    aria-label={`Remove ${att.name}`}
                    className="p-0.5 rounded hover:bg-zinc-200 dark:hover:bg-white/10 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 rounded-xl bg-gray-50 dark:bg-background-dark border border-border-light dark:border-border-dark px-2 py-1.5 focus-within:ring-2 focus-within:ring-indigo-500/40 transition-all duration-100">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_FILE_TYPES}
              onChange={handleFileChange}
              className="hidden"
              aria-label="Attach files or images"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isStreaming}
              aria-label="Attach file or image"
              title="Attach image or code file"
              className="w-9 h-9 shrink-0 flex items-center justify-center rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-white/10 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50 transition-all duration-100 disabled:opacity-50"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              ref={textareaRef}
              id="luna-chat-input"
              name="luna-chat-input"
              aria-label="Message Luna"
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                isStreaming
                  ? 'Wait for response...'
                  : 'Ask Luna... (Shift+Enter for new line)'
              }
              disabled={isStreaming}
              className="flex-1 min-w-0 max-h-[140px] resize-none overflow-y-auto bg-transparent border-0 shadow-none py-1.5 px-1 outline-none ring-0 focus:outline-none focus:ring-0 focus:border-0 focus-visible:outline-none focus-visible:ring-0 text-sm leading-5 disabled:opacity-50"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStop}
                aria-label="Stop generating"
                title="Stop generating"
                className="w-9 h-9 shrink-0 flex items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200 bg-zinc-200/80 dark:bg-white/10 hover:bg-zinc-300/80 dark:hover:bg-white/20 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50 transition-all duration-100"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() && attachments.length === 0}
                aria-label="Send message"
                className="w-9 h-9 shrink-0 flex items-center justify-center rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50 transition-all duration-100 disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>
      </div>
    </>
  );
};

export default ChatBot;
