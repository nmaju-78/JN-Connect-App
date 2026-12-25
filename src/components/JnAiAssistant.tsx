import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Bot,
  Briefcase,
  Calculator,
  Check,
  Copy,
  Download,
  FileText,
  Film,
  Languages,
  Layers,
  Lightbulb,
  Loader2,
  Menu,
  MessageSquare,
  Music,
  Paperclip,
  PenLine,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  compressImageToDataUrl,
  isAudioFile,
  isImageFile,
  isVideoFile,
  uploadAudioFile,
  uploadVideoFile,
} from '../lib/media';
import type {
  JnAiLanguage,
  JnAiMessage,
  JnAiSettings,
  JnAiStyle,
  JnAiTopic,
  PublicProfile,
} from '../types';

interface JnAiAssistantProps {
  currentUser: PublicProfile;
  mode?: 'embedded' | 'modal';
  open?: boolean;
  onClose?: () => void;
}

const DEFAULT_SETTINGS: JnAiSettings = {
  autoSaveTopics: true,
  rememberContext: true,
  responseStyle: 'concise',
  language: 'english',
};

const MAX_SAVED_TOPICS = 60;
const MAX_MESSAGES_PER_TOPIC = 50;

const STYLE_OPTIONS: Array<{ id: JnAiStyle; label: string; hint: string }> = [
  { id: 'concise', label: 'Quick & Short', hint: 'Fastest replies, crisp bullets' },
  { id: 'balanced', label: 'Balanced', hint: 'Clear answers with examples' },
  { id: 'detailed', label: 'Detailed', hint: 'Step-by-step deep explanations' },
];

const LANGUAGE_OPTIONS: Array<{ id: JnAiLanguage; label: string }> = [
  { id: 'english', label: 'English' },
  { id: 'pidgin', label: 'Pidgin' },
  { id: 'yoruba', label: 'Yoruba' },
  { id: 'igbo', label: 'Igbo' },
  { id: 'hausa', label: 'Hausa' },
  { id: 'french', label: 'French' },
];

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
  {
    id: 'draw',
    label: 'Draw logo or picture',
    icon: Sparkles,
    prompt: 'Draw a clean, detailed picture or logo of: ',
  },
  {
    id: 'edit_media',
    label: 'Edit photo, video or file',
    icon: Wand2,
    prompt: 'Crop, blur, draw stickers/arrows, recolor, trim, animate photo, or edit an attached file.',
  },
];

interface AttachedAiObject {
  kind: 'image' | 'video' | 'audio' | 'file';
  fileName: string;
  mimeType: string;
  imageDataUrl?: string;
  mediaUrl?: string;
  documentText?: string;
  documentDataUrl?: string;
}

const EDIT_PRESETS: Record<'image' | 'video' | 'audio' | 'file', Array<{ label: string; prompt: string }>> = {
  image: [
    { label: 'Draw arrow/circle', prompt: 'Draw a bold red circle and arrow pointing to the main subject in this photo.' },
    { label: 'Add sunglasses', prompt: 'Draw cool dark sunglasses on the face in this photo.' },
    { label: 'Crop 1:1', prompt: 'Crop this photo to a clean 1:1 square.' },
    { label: 'Blur face/object', prompt: 'Blur any visible face or sensitive text in this photo.' },
    { label: 'Animate to Video', prompt: 'Animate this photo into a 5-second smooth zoom-in video.' },
    { label: 'B&W Noir', prompt: 'Convert this photo to high-contrast black and white.' },
    { label: 'Warm Cinematic', prompt: 'Apply a warm cinematic color grade with subtle vignette.' },
  ],
  video: [
    { label: 'Draw frame/badge', prompt: 'Draw a clean gold border frame and badge label onto this video.' },
    { label: '9:16 Reel', prompt: 'Crop this video to vertical 9:16 Reel format.' },
    { label: 'Trim first 5s', prompt: 'Trim this video to the first 5 seconds (0s to 5s).' },
    { label: 'Speed 2x', prompt: 'Speed up this video to 2x playback speed.' },
    { label: 'Slow-mo 0.5x', prompt: 'Make this video 0.5x slow motion.' },
    { label: 'Mute audio', prompt: 'Remove audio and mute this video.' },
    { label: 'Extract MP3', prompt: 'Extract the audio from this video as an MP3 file.' },
  ],
  audio: [
    { label: 'Trim 0-10s', prompt: 'Trim this audio clip to the first 10 seconds.' },
    { label: 'Speed 1.5x', prompt: 'Speed up this audio to 1.5x.' },
    { label: 'Boost volume', prompt: 'Boost audio volume cleanly.' },
    { label: 'Convert WAV', prompt: 'Convert this audio to WAV format.' },
  ],
  file: [
    { label: 'Fix & polish', prompt: 'Fix any typos, formatting, or syntax errors and return the updated file.' },
    { label: 'Make clean summary', prompt: 'Rewrite this file cleanly into concise bulleted notes.' },
    { label: 'Translate Yoruba', prompt: 'Translate this file content into clear Yoruba.' },
  ],
};

function makeTopicTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Media question';
  return cleaned.length > 46 ? `${cleaned.slice(0, 45).trim()}…` : cleaned;
}

function formatShortTime(ts: number): string {
  if (!ts) return '';
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function stripMessageForStorage(m: JnAiMessage): JnAiMessage {
  return {
    id: m.id,
    role: m.role,
    text: m.text,
    createdAtMs: m.createdAtMs,
    hasImage: Boolean(m.imageDataUrl || m.hasImage),
    mediaUrl: m.mediaUrl,
    mediaType: m.mediaType,
    fileName: m.fileName,
    editedMediaUrl: m.editedMediaUrl,
    editedMediaType: m.editedMediaType,
    editedFileName: m.editedFileName,
    editedTextPreview: m.editedTextPreview,
  };
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatTopicAsText(topic: JnAiTopic): string {
  const lines = [
    `Topic: ${topic.title}`,
    `Updated: ${new Date(topic.updatedAtMs || topic.createdAtMs || Date.now()).toLocaleString()}`,
    '----------------------------------------',
  ];
  for (const m of topic.messages) {
    lines.push(`${m.role === 'user' ? 'You' : 'JN AI'}: ${m.text}`);
    lines.push('');
  }
  return lines.join('\n');
}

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

function loadSettings(storageKey: string): JnAiSettings {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<JnAiSettings>;
    const validStyles: JnAiStyle[] = ['concise', 'balanced', 'detailed'];
    const validLangs: JnAiLanguage[] = ['english', 'pidgin', 'yoruba', 'igbo', 'hausa', 'french'];
    return {
      autoSaveTopics: typeof parsed.autoSaveTopics === 'boolean' ? parsed.autoSaveTopics : true,
      rememberContext: typeof parsed.rememberContext === 'boolean' ? parsed.rememberContext : true,
      responseStyle:
        parsed.responseStyle && validStyles.includes(parsed.responseStyle)
          ? parsed.responseStyle
          : 'concise',
      language:
        parsed.language && validLangs.includes(parsed.language)
          ? parsed.language
          : 'english',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadInitialTopics(topicsKey: string, legacyHistoryKey: string): JnAiTopic[] {
  try {
    const raw = localStorage.getItem(topicsKey);
    if (raw) {
      const parsed = JSON.parse(raw) as JnAiTopic[];
      if (Array.isArray(parsed)) {
        return parsed
          .filter((t) => t && typeof t.id === 'string' && Array.isArray(t.messages))
          .slice(0, MAX_SAVED_TOPICS);
      }
    }
    // Migrate existing flat single-thread chat into the first saved topic
    const legacyRaw = localStorage.getItem(legacyHistoryKey);
    if (legacyRaw) {
      const legacyMsgs = JSON.parse(legacyRaw) as JnAiMessage[];
      if (Array.isArray(legacyMsgs) && legacyMsgs.length > 0) {
        const firstUser = legacyMsgs.find((m) => m.role === 'user');
        const ts = legacyMsgs[legacyMsgs.length - 1]?.createdAtMs || Date.now();
        return [
          {
            id: `topic_${ts.toString(36)}`,
            title: makeTopicTitle(firstUser?.text || 'Previous chat'),
            pinned: false,
            messages: legacyMsgs.slice(-MAX_MESSAGES_PER_TOPIC).map(stripMessageForStorage),
            createdAtMs: legacyMsgs[0]?.createdAtMs || ts,
            updatedAtMs: ts,
          },
        ];
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

export function JnAiAssistant({
  currentUser,
  mode = 'embedded',
  open = true,
  onClose,
}: JnAiAssistantProps) {
  const legacyHistoryKey = `jn_ai_history_${currentUser.uid}`;
  const topicsKey = `jn_ai_topics_v1_${currentUser.uid}`;
  const settingsKey = `jn_ai_settings_v1_${currentUser.uid}`;

  const [settings, setSettings] = useState<JnAiSettings>(() => loadSettings(settingsKey));
  const [topics, setTopics] = useState<JnAiTopic[]>(() =>
    loadInitialTopics(topicsKey, legacyHistoryKey)
  );
  const [activeTopicId, setActiveTopicId] = useState<string | null>(() => {
    const initial = loadInitialTopics(topicsKey, legacyHistoryKey);
    return initial[0]?.id ?? null;
  });
  const [messages, setMessages] = useState<JnAiMessage[]>(() => {
    const initial = loadInitialTopics(topicsKey, legacyHistoryKey);
    return initial[0]?.messages ?? [];
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const [menuTab, setMenuTab] = useState<'topics' | 'settings'>('topics');
  const [topicSearch, setTopicSearch] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [attachedObject, setAttachedObject] = useState<AttachedAiObject | null>(null);
  const [secondaryImage, setSecondaryImage] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [attachProgress, setAttachProgress] = useState(0);
  const [thinking, setThinking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastRetryPayload, setLastRetryPayload] = useState<{
    text: string;
    attached: AttachedAiObject | null;
    secondary: string | null;
    forceEdit: boolean;
  } | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const cancelledByUserRef = useRef(false);

  // Persist settings
  useEffect(() => {
    try {
      localStorage.setItem(settingsKey, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings, settingsKey]);

  // Persist saved topics
  useEffect(() => {
    try {
      const compact = topics.slice(0, MAX_SAVED_TOPICS).map((t) => ({
        ...t,
        messages: t.messages.slice(-MAX_MESSAGES_PER_TOPIC).map(stripMessageForStorage),
      }));
      localStorage.setItem(topicsKey, JSON.stringify(compact));
    } catch {
      // Ignore quota errors
    }
  }, [topics, topicsKey]);

  // Sync active topic messages into saved topics list when auto-save is enabled
  useEffect(() => {
    if (!settings.autoSaveTopics || !activeTopicId || messages.length === 0) return;
    setTopics((prev) => {
      const idx = prev.findIndex((t) => t.id === activeTopicId);
      const now = Date.now();
      const firstUser = messages.find((m) => m.role === 'user');
      if (idx === -1) {
        const created: JnAiTopic = {
          id: activeTopicId,
          title: makeTopicTitle(firstUser?.text || 'New topic'),
          pinned: false,
          messages: messages.slice(-MAX_MESSAGES_PER_TOPIC).map(stripMessageForStorage),
          createdAtMs: messages[0]?.createdAtMs || now,
          updatedAtMs: now,
        };
        return [created, ...prev].slice(0, MAX_SAVED_TOPICS);
      }
      const existing = prev[idx];
      const next: JnAiTopic = {
        ...existing,
        messages: messages.slice(-MAX_MESSAGES_PER_TOPIC).map(stripMessageForStorage),
        updatedAtMs: now,
      };
      const copy = [...prev];
      copy[idx] = next;
      return copy;
    });
  }, [messages, activeTopicId, settings.autoSaveTopics]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, thinking]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2200);
    return () => clearTimeout(t);
  }, [notice]);

  const sortedAndFilteredTopics = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    return [...topics]
      .filter((t) => {
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          t.messages.some((m) => m.text.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
      });
  }, [topics, topicSearch]);

  const activeTopic = useMemo(
    () => topics.find((t) => t.id === activeTopicId) || null,
    [topics, activeTopicId]
  );

  if (mode === 'modal' && !open) return null;

  const startNewTopic = () => {
    activeAbortRef.current?.abort();
    setActiveTopicId(null);
    setMessages([]);
    setDraft('');
    setAttachedObject(null);
    setSecondaryImage(null);
    setEditMode(false);
    setErrorMsg(null);
    setLastRetryPayload(null);
    setMenuOpen(false);
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  const openSavedTopic = (topic: JnAiTopic) => {
    activeAbortRef.current?.abort();
    setActiveTopicId(topic.id);
    setMessages(topic.messages);
    setDraft('');
    setAttachedObject(null);
    setSecondaryImage(null);
    setEditMode(false);
    setErrorMsg(null);
    setLastRetryPayload(null);
    setMenuOpen(false);
  };

  const togglePinTopic = (topicId: string) => {
    setTopics((prev) =>
      prev.map((t) => (t.id === topicId ? { ...t, pinned: !t.pinned } : t))
    );
  };

  const deleteTopic = (topicId: string) => {
    setTopics((prev) => prev.filter((t) => t.id !== topicId));
    if (activeTopicId === topicId) {
      setActiveTopicId(null);
      setMessages([]);
    }
    setNotice('Topic deleted');
  };

  const commitRename = (topicId: string) => {
    const trimmed = renameDraft.trim().slice(0, 60);
    if (trimmed) {
      setTopics((prev) => prev.map((t) => (t.id === topicId ? { ...t, title: trimmed } : t)));
    }
    setRenamingId(null);
    setRenameDraft('');
  };

  const saveCurrentTopicNow = () => {
    if (messages.length === 0) return;
    const id = activeTopicId || `topic_${Date.now().toString(36)}`;
    const firstUser = messages.find((m) => m.role === 'user');
    const now = Date.now();
    setActiveTopicId(id);
    setTopics((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      const item: JnAiTopic = {
        id,
        title: idx >= 0 ? prev[idx].title : makeTopicTitle(firstUser?.text || 'Saved topic'),
        pinned: idx >= 0 ? prev[idx].pinned : false,
        messages: messages.slice(-MAX_MESSAGES_PER_TOPIC).map(stripMessageForStorage),
        createdAtMs: idx >= 0 ? prev[idx].createdAtMs : messages[0]?.createdAtMs || now,
        updatedAtMs: now,
      };
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = item;
        return copy;
      }
      return [item, ...prev].slice(0, MAX_SAVED_TOPICS);
    });
    setNotice('Topic saved');
  };

  const handleExportAllTopics = () => {
    if (topics.length === 0) {
      setNotice('No saved topics yet');
      return;
    }
    const content = topics.map(formatTopicAsText).join('\n========================================\n\n');
    downloadTextFile('jn-ai-saved-topics.txt', content);
    setNotice('Exported saved topics');
  };

  const handleClearAllTopics = () => {
    setTopics([]);
    setActiveTopicId(null);
    setMessages([]);
    setConfirmClearAll(false);
    setNotice('All saved topics cleared');
    try {
      localStorage.removeItem(topicsKey);
      localStorage.removeItem(legacyHistoryKey);
    } catch {
      // ignore
    }
  };

  const handleAttachObject = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttaching(true);
    setAttachProgress(5);
    setErrorMsg(null);
    try {
      if (isImageFile(file)) {
        const compressed = await compressImageToDataUrl(file, 1280, 420000, (pct) => setAttachProgress(pct));
        setAttachedObject({
          kind: 'image',
          fileName: file.name || 'photo.jpg',
          mimeType: file.type || 'image/jpeg',
          imageDataUrl: compressed.startsWith('data:') ? compressed : undefined,
          mediaUrl: compressed.startsWith('/api/media/') ? compressed : undefined,
        });
      } else if (isVideoFile(file)) {
        const uploadedUrl = await uploadVideoFile(file, (pct) => setAttachProgress(pct));
        setAttachedObject({
          kind: 'video',
          fileName: file.name || 'video.mp4',
          mimeType: file.type || 'video/mp4',
          mediaUrl: uploadedUrl,
        });
        setEditMode(true);
      } else if (isAudioFile(file)) {
        const uploadedUrl = await uploadAudioFile(file, (pct) => setAttachProgress(pct));
        setAttachedObject({
          kind: 'audio',
          fileName: file.name || 'audio.mp3',
          mimeType: file.type || 'audio/mpeg',
          mediaUrl: uploadedUrl,
        });
        setEditMode(true);
      } else if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        if (file.size > 3.8 * 1024 * 1024) {
          throw new Error('PDF file must be under 3.8 MB.');
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => reject(new Error('Could not read the PDF file.'));
          reader.readAsDataURL(file);
        });
        setAttachedObject({
          kind: 'file',
          fileName: file.name || 'document.pdf',
          mimeType: 'application/pdf',
          documentDataUrl: dataUrl,
        });
      } else if (
        file.type.startsWith('text/') ||
        /\.(txt|json|csv|md|html?|svg|xml|js|ts|tsx|py|css)$/i.test(file.name)
      ) {
        if (file.size > 150_000) {
          throw new Error('Text/code document must be under 150 KB.');
        }
        const textContent = await file.text();
        setAttachedObject({
          kind: 'file',
          fileName: file.name || 'document.txt',
          mimeType: file.type || 'text/plain',
          documentText: textContent.slice(0, 100_000),
        });
        setEditMode(true);
      } else {
        throw new Error('Supported objects: Photo, Video, Audio, PDF, or Text/JSON/CSV/SVG/Code files.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to attach file.');
    } finally {
      setAttaching(false);
      setAttachProgress(0);
    }
  };

  const handleAttachSecondaryImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttaching(true);
    setErrorMsg(null);
    try {
      const compressed = await compressImageToDataUrl(file, 960, 280000);
      setSecondaryImage(compressed);
      setEditMode(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to attach overlay photo.');
    } finally {
      setAttaching(false);
    }
  };

  const useOutputForNextEdit = (msg: JnAiMessage) => {
    if (!msg.editedMediaUrl || !msg.editedMediaType) return;
    setAttachedObject({
      kind: msg.editedMediaType,
      fileName: msg.editedFileName || `edited_${msg.editedMediaType}`,
      mimeType:
        msg.editedMediaType === 'video'
          ? 'video/mp4'
          : msg.editedMediaType === 'audio'
          ? 'audio/mpeg'
          : msg.editedMediaType === 'image'
          ? msg.editedFileName?.toLowerCase().endsWith('.png')
            ? 'image/png'
            : 'image/jpeg'
          : 'text/plain',
      mediaUrl: msg.editedMediaType === 'file' ? undefined : msg.editedMediaUrl,
      documentText: msg.editedMediaType === 'file' ? msg.editedTextPreview : undefined,
    });
    setEditMode(true);
    inputRef.current?.focus();
    setNotice('Loaded output for next edit');
  };

  const sendPrompt = async (
    textRaw: string,
    attachedRaw: AttachedAiObject | null,
    secondaryRaw: string | null,
    forceEdit: boolean,
    appendUserMessage = true
  ) => {
    const text = textRaw.trim();
    if ((!text && !attachedRaw) || thinking) return;

    setErrorMsg(null);
    const historyBase =
      !appendUserMessage && messages.length > 0 && messages[messages.length - 1].role === 'user'
        ? messages.slice(0, -1)
        : messages;
    const historyForApi = settings.rememberContext
      ? historyBase.slice(-6).map((m) => ({
          role: m.role,
          text: m.text.slice(0, 900),
        }))
      : [];

    if (!activeTopicId && settings.autoSaveTopics) {
      const newId = `topic_${Date.now().toString(36)}`;
      setActiveTopicId(newId);
    }

    if (appendUserMessage) {
      const userMsg: JnAiMessage = {
        id: `ai_u_${Date.now().toString(36)}`,
        role: 'user',
        text: text || `Attached ${attachedRaw?.fileName || attachedRaw?.kind || 'object'}`,
        imageDataUrl: attachedRaw?.imageDataUrl,
        hasImage: attachedRaw?.kind === 'image',
        mediaUrl: attachedRaw?.mediaUrl,
        mediaType: attachedRaw?.kind,
        fileName: attachedRaw?.fileName,
        createdAtMs: Date.now(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setDraft('');
      setAttachedObject(null);
      setSecondaryImage(null);
    }

    setLastRetryPayload({ text, attached: attachedRaw, secondary: secondaryRaw, forceEdit });
    setThinking(true);

    const streamMsgId = `ai_a_${Date.now().toString(36)}`;
    let insertedStreamBubble = false;
    cancelledByUserRef.current = false;
    const abortController = new AbortController();
    activeAbortRef.current = abortController;
    const isMediaEdit = Boolean(
      attachedRaw ||
        forceEdit ||
        /\b(draw|sketch|paint|illustrate|design|create|generate|make|edit|animate)\b/i.test(text)
    );
    const timeoutId = setTimeout(() => abortController.abort(), isMediaEdit ? 180_000 : 35_000);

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
          imageDataUrl: attachedRaw?.imageDataUrl,
          mediaUrl: attachedRaw?.mediaUrl,
          mediaType: attachedRaw?.kind,
          secondaryImageDataUrl: secondaryRaw?.startsWith('data:') ? secondaryRaw : undefined,
          secondaryMediaUrl: secondaryRaw?.startsWith('/api/media/') ? secondaryRaw : undefined,
          documentText: attachedRaw?.documentText,
          documentDataUrl: attachedRaw?.documentDataUrl,
          fileName: attachedRaw?.fileName,
          mimeType: attachedRaw?.mimeType,
          editMode: forceEdit,
          userName: currentUser.displayName,
          style: settings.responseStyle,
          language: settings.language,
          stream: !isMediaEdit,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream')) {
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          reply?: string;
          error?: string;
          editedMediaUrl?: string;
          editedMediaType?: 'image' | 'video' | 'audio' | 'file';
          editedFileName?: string;
          editedTextPreview?: string;
        };
        if (!res.ok || !data.ok || (!data.reply && !data.editedMediaUrl)) {
          throw new Error(data.error || 'JN AI Assistant could not reply right now.');
        }
        setMessages((prev) => [
          ...prev,
          {
            id: streamMsgId,
            role: 'assistant',
            text: data.reply || 'Done!',
            editedMediaUrl: data.editedMediaUrl,
            editedMediaType: data.editedMediaType,
            editedFileName: data.editedFileName,
            editedTextPreview: data.editedTextPreview,
            createdAtMs: Date.now(),
          },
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
    void sendPrompt(draft, attachedObject, secondaryImage, editMode, true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendPrompt(draft, attachedObject, secondaryImage, editMode, true);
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

  const content = (
    <div
      className={`relative flex flex-col bg-white ${
        mode === 'modal'
          ? 'w-full sm:max-w-2xl h-[88dvh] sm:h-[78dvh] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200'
          : 'rounded-3xl border border-slate-200/85 shadow-xs overflow-hidden h-[calc(100dvh-230px)] min-h-[500px]'
      }`}
    >
      {/* Header */}
      <div className="px-3.5 py-3 bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              setMenuTab('topics');
              setMenuOpen((prev) => !prev);
            }}
            aria-label="Open JN AI menu"
            title="Topics & AI settings"
            className="relative min-h-[36px] min-w-[36px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <Menu className="w-4 h-4" />
            {topics.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-bold flex items-center justify-center tabular-nums">
                {topics.length > 99 ? '99+' : topics.length}
              </span>
            )}
          </button>
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shadow-md shrink-0">
            <Sparkles className="w-4.5 h-4.5 text-white" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-sm truncate">JN AI Assistant</h2>
            <p className="text-[11px] text-emerald-200/90 truncate">
              {activeTopic ? activeTopic.title : settings.autoSaveTopics ? 'Auto-saving topics on device' : 'Unsaved chat mode'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {messages.length > 0 && !settings.autoSaveTopics && (
            <button
              type="button"
              onClick={saveCurrentTopicNow}
              title="Save this topic"
              aria-label="Save this topic"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <Bookmark className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={startNewTopic}
            title="New topic"
            aria-label="New topic"
            className="min-h-[36px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center gap-1 text-xs font-semibold cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">New</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuTab('settings');
              setMenuOpen(true);
            }}
            title="AI settings"
            aria-label="AI settings"
            className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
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

      {/* Subtle status toast */}
      {notice && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 px-3 py-1.5 rounded-full bg-slate-900 text-white text-xs font-semibold shadow-lg">
          {notice}
        </div>
      )}

      {/* In-Chat Slide-Over Menu (Saved Topics & AI Settings) */}
      {menuOpen && (
        <div
          className="absolute inset-0 top-[60px] z-20 bg-slate-950/35 backdrop-blur-[1px] flex"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="w-full max-w-xs h-full bg-white border-r border-slate-200 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Menu Tabs */}
            <div className="p-2.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex-1 grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => setMenuTab('topics')}
                  className={`py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    menuTab === 'topics'
                      ? 'bg-white text-emerald-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Topics ({topics.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMenuTab('settings')}
                  className={`py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    menuTab === 'settings'
                      ? 'bg-white text-emerald-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Settings</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {menuTab === 'topics' ? (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="p-2.5 space-y-2 border-b border-slate-100">
                  <button
                    type="button"
                    onClick={startNewTopic}
                    className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Start New Topic</span>
                  </button>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={topicSearch}
                      onChange={(e) => setTopicSearch(e.target.value)}
                      placeholder="Search saved topics..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-100 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 border border-transparent focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                  {sortedAndFilteredTopics.length === 0 ? (
                    <div className="py-10 px-4 text-center space-y-1.5">
                      <MessageSquare className="w-7 h-7 text-slate-300 mx-auto" />
                      <p className="text-xs font-semibold text-slate-600">
                        {topics.length === 0 ? 'No saved topics yet' : 'No matching topics'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Every topic you chat about is saved here automatically.
                      </p>
                    </div>
                  ) : (
                    sortedAndFilteredTopics.map((topic) => {
                      const isActive = topic.id === activeTopicId;
                      const lastMsg = topic.messages[topic.messages.length - 1];
                      return (
                        <div
                          key={topic.id}
                          className={`rounded-xl border p-2.5 transition-colors ${
                            isActive
                              ? 'bg-emerald-50/80 border-emerald-300'
                              : 'bg-white border-slate-200/80 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {renamingId === topic.id ? (
                            <form
                              className="flex items-center gap-1.5"
                              onSubmit={(e) => {
                                e.preventDefault();
                                commitRename(topic.id);
                              }}
                            >
                              <input
                                autoFocus
                                type="text"
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white border border-emerald-400 text-xs text-slate-900 focus:outline-none"
                              />
                              <button
                                type="submit"
                                className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                                aria-label="Save title"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            </form>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => openSavedTopic(topic)}
                                className="w-full text-left cursor-pointer space-y-0.5"
                              >
                                <div className="flex items-center gap-1.5">
                                  {topic.pinned && <Pin className="w-3 h-3 text-emerald-600 shrink-0" />}
                                  <span className="text-xs font-bold text-slate-900 truncate flex-1">
                                    {topic.title}
                                  </span>
                                </div>
                                {lastMsg && (
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {lastMsg.role === 'user' ? 'You: ' : 'AI: '}
                                    {lastMsg.text}
                                  </p>
                                )}
                                <p className="text-[10px] text-slate-400 tabular-nums">
                                  {topic.messages.length} msg{topic.messages.length === 1 ? '' : 's'} ·{' '}
                                  {formatShortTime(topic.updatedAtMs)}
                                </p>
                              </button>
                              <div className="mt-1.5 pt-1.5 border-t border-slate-100 flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => togglePinTopic(topic.id)}
                                  title={topic.pinned ? 'Unpin' : 'Pin'}
                                  aria-label={topic.pinned ? 'Unpin topic' : 'Pin topic'}
                                  className="p-1 rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-emerald-700 cursor-pointer"
                                >
                                  {topic.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingId(topic.id);
                                    setRenameDraft(topic.title);
                                  }}
                                  title="Rename topic"
                                  aria-label="Rename topic"
                                  className="p-1 rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-emerald-700 cursor-pointer"
                                >
                                  <PenLine className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    downloadTextFile(
                                      `jn-ai-${topic.id}.txt`,
                                      formatTopicAsText(topic)
                                    );
                                    setNotice('Topic exported');
                                  }}
                                  title="Export topic"
                                  aria-label="Export topic"
                                  className="p-1 rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-emerald-700 cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteTopic(topic.id)}
                                  title="Delete topic"
                                  aria-label="Delete topic"
                                  className="p-1 rounded-md text-slate-500 hover:bg-rose-100 hover:text-rose-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-3 space-y-4">
                {/* Auto-save Toggle */}
                <label className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">Auto-save topics</p>
                    <p className="text-[11px] text-slate-500">
                      Save every conversation topic on this device
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoSaveTopics}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, autoSaveTopics: e.target.checked }))
                    }
                    className="w-4 h-4 accent-emerald-600 cursor-pointer"
                  />
                </label>

                {/* Remember Context Toggle */}
                <label className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">Remember chat context</p>
                    <p className="text-[11px] text-slate-500">
                      Keep recent turns in mind (off = fastest replies)
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.rememberContext}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, rememberContext: e.target.checked }))
                    }
                    className="w-4 h-4 accent-emerald-600 cursor-pointer"
                  />
                </label>

                {/* Response Style */}
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-slate-900 px-0.5">Reply style</p>
                  <div className="space-y-1.5">
                    {STYLE_OPTIONS.map((opt) => {
                      const selected = settings.responseStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setSettings((s) => ({ ...s, responseStyle: opt.id }))
                          }
                          className={`w-full text-left px-3 py-2 rounded-xl border cursor-pointer transition-colors ${
                            selected
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                              : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold">{opt.label}</span>
                            {selected && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                          </div>
                          <p className="text-[11px] text-slate-500">{opt.hint}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Language */}
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-slate-900 px-0.5">Reply language</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {LANGUAGE_OPTIONS.map((lang) => {
                      const selected = settings.language === lang.id;
                      return (
                        <button
                          key={lang.id}
                          type="button"
                          onClick={() =>
                            setSettings((s) => ({ ...s, language: lang.id }))
                          }
                          className={`px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                            selected
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {lang.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Export / Clear */}
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <button
                    type="button"
                    onClick={handleExportAllTopics}
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export All Topics (.txt)</span>
                  </button>
                  {!confirmClearAll ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(true)}
                      disabled={topics.length === 0 && messages.length === 0}
                      className="w-full py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear All Saved Topics</span>
                    </button>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                      <p className="text-[11px] font-semibold text-rose-800">
                        Delete all {topics.length} saved topic{topics.length === 1 ? '' : 's'} from this device?
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmClearAll(false)}
                          className="py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleClearAllTopics}
                          className="py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Delete All
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/70">
        {messages.length === 0 ? (
          <div className="py-5 space-y-4 max-w-lg mx-auto">
            <div className="text-center space-y-1.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <Bot className="w-6 h-6" />
              </div>
              <h3 className="font-display font-bold text-base text-slate-900">
                Hi {currentUser.displayName.split(' ')[0]}, how can I help?
              </h3>
              <p className="text-xs text-slate-500">
                Tap the menu icon to view saved topics or customize JN AI settings.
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
                  {(m.imageDataUrl || (m.mediaUrl && m.mediaType === 'image')) && (
                    <img
                      src={m.imageDataUrl || m.mediaUrl}
                      alt="Attached"
                      className="max-h-48 rounded-xl mb-2 object-cover"
                    />
                  )}
                  {m.mediaUrl && m.mediaType === 'video' && (
                    <video
                      src={m.mediaUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="max-h-56 w-full rounded-xl mb-2 bg-black"
                    />
                  )}
                  {m.mediaUrl && m.mediaType === 'audio' && (
                    <audio src={m.mediaUrl} controls className="w-full mb-2" />
                  )}
                  {!m.mediaUrl && m.fileName && m.mediaType === 'file' && (
                    <div className={`mb-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${isUser ? 'bg-emerald-700/70 text-white' : 'bg-slate-100 text-slate-700'}`}>
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{m.fileName}</span>
                    </div>
                  )}
                  {!m.imageDataUrl && !m.mediaUrl && m.hasImage && (
                    <p className={`text-[11px] mb-1 ${isUser ? 'text-emerald-100' : 'text-slate-400'}`}>
                      [Image attached]
                    </p>
                  )}
                  {isUser ? (
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{m.text}</p>
                  ) : (
                    <div className="space-y-1 text-sm break-words">{formatAiText(m.text)}</div>
                  )}
                  {!isUser && m.editedMediaUrl && (
                    <div className="mt-2.5 space-y-2">
                      {m.editedMediaType === 'image' && (
                        <img
                          src={m.editedMediaUrl}
                          alt="Edited result"
                          className="max-h-64 w-full rounded-xl object-contain bg-slate-100 border border-slate-200"
                        />
                      )}
                      {m.editedMediaType === 'video' && (
                        <video
                          src={m.editedMediaUrl}
                          controls
                          playsInline
                          preload="metadata"
                          className="max-h-72 w-full rounded-xl bg-black border border-slate-200"
                        />
                      )}
                      {m.editedMediaType === 'audio' && (
                        <audio src={m.editedMediaUrl} controls className="w-full" />
                      )}
                      {m.editedMediaType === 'file' && (
                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                            <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="truncate">{m.editedFileName || 'Edited document'}</span>
                          </div>
                          {m.editedTextPreview && (
                            <pre className="p-2 rounded-lg bg-slate-900 text-emerald-200 text-[11px] font-mono max-h-40 overflow-auto whitespace-pre-wrap">
                              {m.editedTextPreview}
                            </pre>
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`${m.editedMediaUrl}${m.editedMediaUrl.includes('?') ? '&' : '?'}download=1`}
                          download={m.editedFileName || true}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => useOutputForNextEdit(m)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold cursor-pointer transition-colors"
                        >
                          <Wand2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Edit again</span>
                        </button>
                      </div>
                    </div>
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
              <span>
                {editMode ||
                lastRetryPayload?.attached ||
                /\b(draw|sketch|paint|illustrate|design|create|generate|animate)\b/i.test(
                  lastRetryPayload?.text || ''
                )
                  ? 'JN AI is creating or editing your media...'
                  : 'JN AI is replying...'}
              </span>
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
                onClick={() =>
                  void sendPrompt(
                    lastRetryPayload.text,
                    lastRetryPayload.attached,
                    lastRetryPayload.secondary,
                    lastRetryPayload.forceEdit,
                    false
                  )
                }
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
        {attaching && (
          <div className="flex items-center gap-2 text-xs text-emerald-700 font-semibold">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Uploading object... {attachProgress > 0 ? `${attachProgress}%` : ''}</span>
          </div>
        )}

        {attachedObject && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative inline-flex items-center gap-2 p-1.5 pr-7 rounded-xl bg-slate-100 border border-slate-200">
                {attachedObject.kind === 'image' && (attachedObject.imageDataUrl || attachedObject.mediaUrl) ? (
                  <img
                    src={attachedObject.imageDataUrl || attachedObject.mediaUrl}
                    alt={attachedObject.fileName}
                    className="h-12 w-12 rounded-lg object-cover"
                  />
                ) : attachedObject.kind === 'video' ? (
                  <div className="h-12 w-12 rounded-lg bg-slate-900 text-white flex items-center justify-center">
                    <Film className="w-5 h-5 text-emerald-400" />
                  </div>
                ) : attachedObject.kind === 'audio' ? (
                  <div className="h-12 w-12 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <Music className="w-5 h-5" />
                  </div>
                ) : (
                  <div className="h-12 w-12 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center">
                    <FileText className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 max-w-[160px]">
                  <p className="text-xs font-bold text-slate-900 truncate">{attachedObject.fileName}</p>
                  <p className="text-[10px] font-semibold uppercase text-slate-500">{attachedObject.kind}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttachedObject(null);
                    setSecondaryImage(null);
                    setEditMode(false);
                  }}
                  aria-label="Remove attached object"
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>

              {(attachedObject.kind === 'image' || attachedObject.kind === 'video') && (
                secondaryImage ? (
                  <div className="relative inline-flex items-center gap-1.5 p-1.5 pr-6 rounded-xl bg-emerald-50 border border-emerald-200">
                    <img src={secondaryImage} alt="Overlay" className="h-10 w-10 rounded-lg object-cover" />
                    <span className="text-[11px] font-semibold text-emerald-800">Overlay image</span>
                    <button
                      type="button"
                      onClick={() => setSecondaryImage(null)}
                      aria-label="Remove overlay image"
                      className="absolute top-1 right-1 w-4 h-4 rounded-full bg-slate-900 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ) : (
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer">
                    <Layers className="w-3.5 h-3.5 text-emerald-600" />
                    <span>+ Overlay photo/logo</span>
                    <input type="file" accept="image/*" onChange={handleAttachSecondaryImage} className="sr-only" />
                  </label>
                )
              )}

              <button
                type="button"
                onClick={() => setEditMode((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                  editMode
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>{editMode ? 'Edit Object: ON' : 'Edit Object'}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {EDIT_PRESETS[attachedObject.kind].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setEditMode(true);
                    setDraft(preset.prompt);
                    inputRef.current?.focus();
                  }}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-end gap-2">
          <label
            title="Attach photo, video, audio, or document"
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            {attaching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
            <input
              type="file"
              accept="image/*,video/*,audio/*,.pdf,.txt,.json,.csv,.md,.html,.svg"
              onChange={handleAttachObject}
              className="sr-only"
            />
          </label>
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              attachedObject
                ? `Tell JN AI how to edit or analyze this ${attachedObject.kind}...`
                : 'Ask JN AI or attach photo/video/file to edit...'
            }
            className="flex-1 max-h-28 min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-100 focus:bg-white border border-transparent focus:border-emerald-600 focus:outline-none text-sm text-slate-900 resize-none"
          />
          <button
            type="submit"
            disabled={thinking || attaching || (!draft.trim() && !attachedObject)}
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
