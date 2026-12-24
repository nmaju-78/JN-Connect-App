import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Briefcase,
  Calculator,
  Check,
  Copy,
  ImagePlus,
  Languages,
  Lightbulb,
  Loader2,
  PenLine,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { compressImageToDataUrl } from '../lib/media';
import type { JnAiMessage, PublicProfile } from '../types';

interface JnAiAssistantProps {
  currentUser: PublicProfile;
  mode?: 'embedded' | 'modal';
  open?: boolean;
  onClose?: () => void;
}

const QUICK_TASKS = [
  {
    id: 'solve',
    label: 'Solve a problem',
    icon: Lightbulb,
    prompt: 'Help me solve this problem step by step: ',
  },
  {
    id: 'caption',
    label: 'Write a post caption',
    icon: PenLine,
    prompt: 'Write 3 engaging social media captions with hashtags for: ',
  },
  {
    id: 'business',
    label: 'Reply to a customer',
    icon: Briefcase,
    prompt: 'Write a polite, professional customer reply for my business page about: ',
  },
  {
    id: 'math',
    label: 'Math & study help',
    icon: Calculator,
    prompt: 'Explain and solve this clearly step by step: ',
  },
  {
    id: 'translate',
    label: 'Translate or polish',
    icon: Languages,
    prompt: 'Improve the grammar and clarity (or translate) this message: ',
  },
];

function formatAiText(text: string): React.ReactNode {
  const lines = text.split('\n');
  const elements: React.ReactNode[] = [];
  let inCode = false;
  let codeLines: string[] = [];

  const renderInline = (line: string, keyPrefix: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code
            key={`${keyPrefix}-c-${idx}`}
            className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-900 text-[12px] font-mono"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
    });
  };

  lines.forEach((line, idx) => {
    if (line.trim().startsWith('```')) {
      if (!inCode) {
        inCode = true;
        codeLines = [];
      } else {
        inCode = false;
        elements.push(
          <pre
            key={`code-${idx}`}
            className="my-2 p-3 rounded-xl bg-slate-900 text-emerald-200 text-xs font-mono overflow-x-auto"
          >
            <code>{codeLines.join('\n')}</code>
          </pre>
        );
        codeLines = [];
      }
      return;
    }

    if (inCode) {
      codeLines.push(line);
      return;
    }

    if (!line.trim()) {
      elements.push(<div key={`sp-${idx}`} className="h-2" />);
      return;
    }

    if (/^#{1,3}\s+/.test(line)) {
      elements.push(
        <p key={`h-${idx}`} className="font-display font-bold text-sm text-slate-900 mt-1">
          {renderInline(line.replace(/^#{1,3}\s+/, ''), `h-${idx}`)}
        </p>
      );
      return;
    }

    if (/^[-*•]\s+/.test(line.trim())) {
      elements.push(
        <div key={`li-${idx}`} className="flex items-start gap-2 pl-1">
          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          <span className="flex-1">{renderInline(line.trim().replace(/^[-*•]\s+/, ''), `li-${idx}`)}</span>
        </div>
      );
      return;
    }

    const numMatch = line.trim().match(/^(\d+\.)\s+(.*)$/);
    if (numMatch) {
      elements.push(
        <div key={`ol-${idx}`} className="flex items-start gap-2 pl-1">
          <span className="font-semibold text-emerald-700 shrink-0 tabular-nums">{numMatch[1]}</span>
          <span className="flex-1">{renderInline(numMatch[2], `ol-${idx}`)}</span>
        </div>
      );
      return;
    }

    elements.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInline(line, `p-${idx}`)}
      </p>
    );
  });

  if (inCode && codeLines.length > 0) {
    elements.push(
      <pre
        key="code-tail"
        className="my-2 p-3 rounded-xl bg-slate-900 text-emerald-200 text-xs font-mono overflow-x-auto"
      >
        <code>{codeLines.join('\n')}</code>
      </pre>
    );
  }

  return elements;
}

export function JnAiAssistant({
  currentUser,
  mode = 'embedded',
  open = true,
  onClose,
}: JnAiAssistantProps) {
  const storageKey = `jn_ai_history_${currentUser.uid}`;
  const [messages, setMessages] = useState<JnAiMessage[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as JnAiMessage[];
      return Array.isArray(parsed) ? parsed.slice(-40) : [];
    } catch {
      return [];
    }
  });
  const [draft, setDraft] = useState('');
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastRetryPayload, setLastRetryPayload] = useState<{ text: string; image: string | null } | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const cancelledByUserRef = useRef(false);

  useEffect(() => {
    try {
      const toStore = messages.slice(-40).map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        createdAtMs: m.createdAtMs,
        hasImage: Boolean(m.imageDataUrl || m.hasImage),
      }));
      localStorage.setItem(storageKey, JSON.stringify(toStore));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages, storageKey]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, thinking]);

  if (mode === 'modal' && !open) return null;

  const handleAttachImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttaching(true);
    setErrorMsg(null);
    try {
      const compressed = await compressImageToDataUrl(file, 1024, 320000);
      setAttachedImage(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to attach image.');
    } finally {
      setAttaching(false);
    }
  };

  const sendPrompt = async (textRaw: string, imageRaw: string | null, appendUserMessage = true) => {
    const text = textRaw.trim();
    if ((!text && !imageRaw) || thinking) return;

    setErrorMsg(null);
    const historyBase =
      !appendUserMessage && messages.length > 0 && messages[messages.length - 1].role === 'user'
        ? messages.slice(0, -1)
        : messages;
    const historyForApi = historyBase.slice(-6).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 900),
    }));

    if (appendUserMessage) {
      const userMsg: JnAiMessage = {
        id: `ai_u_${Date.now().toString(36)}`,
        role: 'user',
        text: text || 'Attached image',
        imageDataUrl: imageRaw || undefined,
        hasImage: Boolean(imageRaw),
        createdAtMs: Date.now(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setDraft('');
      setAttachedImage(null);
    }

    setLastRetryPayload({ text, image: imageRaw });
    setThinking(true);

    const streamMsgId = `ai_a_${Date.now().toString(36)}`;
    let insertedStreamBubble = false;
    cancelledByUserRef.current = false;
    const abortController = new AbortController();
    activeAbortRef.current = abortController;
    const timeoutId = setTimeout(() => abortController.abort(), 30_000);

    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error('Please sign in to chat with JN AI Assistant.');
      }

      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
        },
        signal: abortController.signal,
        body: JSON.stringify({
          message: text,
          history: historyForApi,
          imageDataUrl: imageRaw || undefined,
          userName: currentUser.displayName,
          stream: true,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream')) {
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          reply?: string;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.reply) {
          throw new Error(data.error || 'JN AI Assistant could not reply right now.');
        }
        setMessages((prev) => [
          ...prev,
          { id: streamMsgId, role: 'assistant', text: data.reply!, createdAtMs: Date.now() },
        ]);
        setLastRetryPayload(null);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error('Streaming is unavailable in this browser. Please try again.');
      }

      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';

      const processChunkBlock = (rawEvent: string) => {
        const dataLine = rawEvent
          .split(/\r?\n/)
          .find((line) => line.startsWith('data:'));
        if (!dataLine) return;
        const jsonStr = dataLine.slice(5).trim();
        if (!jsonStr) return;
        const payload = JSON.parse(jsonStr) as {
          delta?: string;
          done?: boolean;
          error?: string;
        };
        if (payload.error) {
          throw new Error(payload.error);
        }
        if (payload.delta) {
          fullText += payload.delta;
          if (!insertedStreamBubble) {
            insertedStreamBubble = true;
            setThinking(false);
            setMessages((prev) => [
              ...prev,
              { id: streamMsgId, role: 'assistant', text: fullText, createdAtMs: Date.now() },
            ]);
          } else {
            setMessages((prev) =>
              prev.map((m) => (m.id === streamMsgId ? { ...m, text: fullText } : m))
            );
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() || '';
        for (const rawEvent of events) {
          processChunkBlock(rawEvent);
        }
      }
      if (buffer.trim()) {
        processChunkBlock(buffer);
      }

      if (!fullText.trim()) {
        throw new Error('JN AI Assistant returned an empty response. Please rephrase and try again.');
      }
      setLastRetryPayload(null);
    } catch (err) {
      if (insertedStreamBubble) {
        setMessages((prev) => prev.filter((m) => m.id !== streamMsgId || m.text.trim().length > 0));
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (cancelledByUserRef.current) {
          setErrorMsg('Stopped waiting for a reply.');
        } else {
          setErrorMsg('JN AI Assistant timed out waiting for a reply. Please tap Retry.');
        }
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Something went wrong talking to JN AI Assistant.');
      }
    } finally {
      clearTimeout(timeoutId);
      if (activeAbortRef.current === abortController) {
        activeAbortRef.current = null;
      }
      setThinking(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(draft, attachedImage, true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendPrompt(draft, attachedImage, true);
    }
  };

  const handleCopy = async (msg: JnAiMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId((curr) => (curr === msg.id ? null : curr)), 1800);
    } catch {
      // ignore
    }
  };

  const handleClear = () => {
    setMessages([]);
    setErrorMsg(null);
    setLastRetryPayload(null);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  };

  const content = (
    <div
      className={`flex flex-col bg-white ${
        mode === 'modal'
          ? 'w-full sm:max-w-2xl h-[88dvh] sm:h-[78dvh] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200'
          : 'rounded-3xl border border-slate-200/85 shadow-xs overflow-hidden h-[calc(100dvh-230px)] min-h-[500px]'
      }`}
    >
      {/* Header */}
      <div className="px-4 py-3.5 bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shadow-md shrink-0">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-sm sm:text-base truncate">
              JN AI Assistant
            </h2>
            <p className="text-[11px] text-emerald-200/90 truncate">
              Ask questions, solve problems, draft replies & analyze photos
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              title="Clear chat"
              aria-label="Clear chat"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          {mode === 'modal' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close JN AI Assistant"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/70">
        {messages.length === 0 ? (
          <div className="py-6 space-y-5 max-w-lg mx-auto">
            <div className="text-center space-y-1.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <Bot className="w-6 h-6" />
              </div>
              <h3 className="font-display font-bold text-base text-slate-900">
                Hi {currentUser.displayName.split(' ')[0]}, how can I help?
              </h3>
              <p className="text-xs text-slate-500">
                Chat naturally, upload a photo of a task, or pick a quick shortcut below.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {QUICK_TASKS.map((task) => {
                const Icon = task.icon;
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => {
                      setDraft(task.prompt);
                      inputRef.current?.focus();
                    }}
                    className="flex items-center gap-2.5 px-3.5 py-3 rounded-2xl bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 text-left text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                  >
                    <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="truncate">{task.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          messages.map((m) => {
            const isUser = m.role === 'user';
            return (
              <div key={m.id} className={`flex items-end gap-2.5 ${isUser ? 'flex-row-reverse' : ''}`}>
                {!isUser && (
                  <div className="w-7 h-7 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Sparkles className="w-3.5 h-3.5" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-2xs ${
                    isUser
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white text-slate-800 border border-slate-200/85'
                  }`}
                >
                  {m.imageDataUrl && (
                    <img
                      src={m.imageDataUrl}
                      alt="Attached"
                      className="max-h-48 rounded-xl mb-2 object-cover"
                    />
                  )}
                  {!m.imageDataUrl && m.hasImage && (
                    <p className={`text-[11px] mb-1 ${isUser ? 'text-emerald-100' : 'text-slate-400'}`}>
                      [Image attached]
                    </p>
                  )}
                  {isUser ? (
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{m.text}</p>
                  ) : (
                    <div className="space-y-1 text-sm break-words">{formatAiText(m.text)}</div>
                  )}
                  {!isUser && (
                    <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => void handleCopy(m)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
                      >
                        {copiedId === m.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span className="text-emerald-600">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {thinking && (
          <div className="flex items-end gap-2.5">
            <div className="w-7 h-7 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5 animate-pulse" />
            </div>
            <div className="px-3.5 py-2.5 rounded-2xl bg-white border border-slate-200 shadow-2xs flex items-center gap-2.5 text-xs font-semibold text-slate-600">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
              <span>JN AI is replying...</span>
              <button
                type="button"
                onClick={() => {
                  cancelledByUserRef.current = true;
                  activeAbortRef.current?.abort();
                }}
                className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
              >
                Stop
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
            <span className="leading-relaxed">{errorMsg}</span>
            {lastRetryPayload && (
              <button
                type="button"
                onClick={() => void sendPrompt(lastRetryPayload.text, lastRetryPayload.image, false)}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 font-semibold hover:bg-rose-100 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 bg-white border-t border-slate-200 space-y-2 shrink-0 pb-safe"
      >
        {attachedImage && (
          <div className="relative inline-block">
            <img
              src={attachedImage}
              alt="Ready to send"
              className="h-16 w-16 rounded-xl object-cover border border-slate-200"
            />
            <button
              type="button"
              onClick={() => setAttachedImage(null)}
              aria-label="Remove image"
              className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <label
            title="Attach photo"
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            {attaching ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
            <input
              type="file"
              accept="image/*"
              onChange={handleAttachImage}
              className="sr-only"
            />
          </label>
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask JN AI anything..."
            className="flex-1 max-h-28 min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-100 focus:bg-white border border-transparent focus:border-emerald-600 focus:outline-none text-sm text-slate-900 resize-none"
          />
          <button
            type="submit"
            disabled={thinking || (!draft.trim() && !attachedImage)}
            aria-label="Send to JN AI"
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0 transition-colors"
          >
            {thinking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
      </form>
    </div>
  );

  if (mode === 'modal') {
    return (
      <div
        className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
        onClick={onClose}
      >
        <div className="w-full sm:w-auto flex justify-center" onClick={(e) => e.stopPropagation()}>
          {content}
        </div>
      </div>
    );
  }

  return content;
}
