import React, { useState, useRef, useEffect, useCallback } from 'react';
import { sendChatMessageStreaming } from '../../services/ai/chatbotService';
import { useAuth } from '../../contexts/AuthContext';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { normalizeMarkdown, markdownTableComponents } from '../../utils/markdownUtils';
import { useData } from '../../contexts/DataContext';
import { getContentLanguageLabel } from '../../services/api/youtubeService';
import { adminService } from '../../services/api/adminService';
import LunaMark from '../../components/common/LunaMark';
import LunaWordmark from '../../components/common/LunaWordmark';

interface ChatBotProps {
  isOpen: boolean;
  onClose: () => void;
}

function buildLunaSystemPrompt(language: string, userContext?: string): string {
  return `You are Luna, Relearn.ai's learning companion.
${userContext ? `User Profile Context:\n${userContext}` : ''}
Adapt your explanation depth, pacing, and tone naturally to the user's request.
You help learners:
- Understand concepts clearly with practical examples
- Create, refine, and follow structured learning plans
- Debug code and reason through programming problems
- Prepare for exams and revise effectively
- Receive constructive, encouraging feedback

Be concise, clear, and helpful. Use markdown formatting where useful.
IMPORTANT: ALWAYS RESPOND IN ${language}. Keep technical terms in English.`;
}

const ChatBot: React.FC<ChatBotProps> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const { contentLanguage } = useData();

  const firstName = user?.name?.split(' ')[0] || '';
  const [messages, setMessages] = useState<{ role: 'user' | 'bot'; text: string }[]>([
    {
      role: 'bot',
      text: `Hi${firstName ? ` ${firstName}` : ''}! I'm Luna, your learning companion. Tell me what you want to learn, and we'll turn it into a structured plan together.`
    }
  ]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const streamingIndexRef = useRef<number>(-1);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;

    if (user?.id) {
      adminService.updatePresence(user.id);
    }

    const userMessage = input.trim();
    setInput('');
    setIsStreaming(true);

    setMessages(prev => {
      const updated = [...prev, { role: 'user' as const, text: userMessage }, { role: 'bot' as const, text: '' }];
      streamingIndexRef.current = updated.length - 1;
      return updated;
    });

    try {
      const history = messages.slice(1).map(m => ({
        role: m.role === 'user' ? 'user' as const : 'model' as const,
        parts: [{ text: m.text }]
      }));

      const userContext = user ? `
        Name: ${user.name}
        Level: ${user.academicLevel}
        Goals: ${user.learningGoals?.join(', ')}
        Strong Subjects: ${user.strongSubjects?.join(', ')}
        Weak Subjects: ${user.weakSubjects?.join(', ')}
        Preferred Study Time: ${user.preferredStudyTime}
      ` : undefined;

      const lang = getContentLanguageLabel(contentLanguage);
      const lunaPrompt = buildLunaSystemPrompt(lang, userContext);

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
        lunaPrompt
      );
    } catch {
      setMessages(prev => {
        const updated = [...prev];
        const idx = streamingIndexRef.current;
        if (idx >= 0 && idx < updated.length) {
          updated[idx] = { ...updated[idx], text: 'Sorry, I encountered an error. Please try again.' };
        }
        return updated;
      });
    } finally {
      setIsStreaming(false);
      streamingIndexRef.current = -1;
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
          bottom-0 right-0 w-full h-[80vh] rounded-t-3xl md:h-screen md:w-[400px] md:rounded-none
          ${isOpen ? 'translate-y-0 md:translate-x-0' : 'translate-y-full md:translate-y-0 md:translate-x-full'}
        `}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-border-light dark:border-border-dark flex items-center justify-between bg-surface-light/95 dark:bg-zinc-900/95 backdrop-blur-md text-zinc-900 dark:text-zinc-100 md:rounded-none rounded-t-3xl shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-zinc-900/5 dark:bg-white/10 border border-zinc-900/10 dark:border-white/15 flex items-center justify-center shrink-0">
              <LunaMark size="sm" animate={false} className="text-primary dark:text-blue-400" />
            </div>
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
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Luna"
            className="p-2 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-900/5 dark:hover:bg-white/10 rounded-full transition-colors shrink-0"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar">
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-fade-in`}
            >
              <div
                className={`max-w-[80%] p-3 rounded-2xl text-sm ${
                  msg.role === 'user'
                    ? 'bg-indigo-600 text-white rounded-tr-none'
                    : 'bg-gray-100 dark:bg-gray-800 text-text-primary-light dark:text-text-primary-dark rounded-tl-none'
                }`}
              >
                {msg.role === 'bot' ? (
                  msg.text ? (
                    <div className="prose-content leading-relaxed markdown-body">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={markdownTableComponents}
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
                  msg.text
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
          className="p-4 border-t border-border-light dark:border-border-dark bg-surface-light dark:bg-surface-dark shrink-0"
        >
          <div className="relative flex items-center">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={isStreaming ? 'Wait for response...' : 'Ask Luna...'}
              disabled={isStreaming}
              className="w-full p-3 pr-12 rounded-xl bg-gray-50 dark:bg-background-dark border border-border-light dark:border-border-dark outline-none focus:ring-2 focus:ring-indigo-500/30 transition-all text-sm disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isStreaming || !input.trim()}
              aria-label="Send message"
              className="absolute right-2 p-2 text-indigo-600 hover:scale-110 transition-transform disabled:opacity-50 disabled:hover:scale-100"
            >
              <span className="material-symbols-outlined">send</span>
            </button>
          </div>
        </form>
      </div>
    </>
  );
};

export default ChatBot;
