import React, { useState } from 'react';
import { Loader2, Send, X } from 'lucide-react';
import { usePostComments } from '../hooks/useSocialData';
import { formatRelativeTime } from '../lib/validation';
import { Avatar } from './Avatar';

interface CommentsSheetProps {
  postId: string | null;
  postAuthorName?: string;
  onClose: () => void;
  onAddComment: (postId: string, text: string) => Promise<void>;
}

export function CommentsSheet({
  postId,
  postAuthorName,
  onClose,
  onAddComment,
}: CommentsSheetProps) {
  const { comments, loading, error: loadError } = usePostComments(postId);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  if (!postId) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setSendError(null);
    try {
      await onAddComment(postId, text);
      setText('');
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Unable to post comment.';
      if (msg.startsWith('{')) {
        try {
          const parsed = JSON.parse(msg) as { error?: string };
          if (parsed.error) msg = 'Could not post comment right now. Please try again.';
        } catch {
          // keep fallback
        }
      }
      setSendError(msg);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl flex flex-col max-h-[82vh] shadow-xl">
        <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">Comments</h3>
            {postAuthorName && (
              <p className="text-xs text-slate-500">On {postAuthorName}’s post</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments"
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {loading ? (
            <div className="py-10 flex items-center justify-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : loadError ? (
            <div className="py-8 text-center">
              <p className="text-xs text-rose-700 font-medium">{loadError}</p>
            </div>
          ) : comments.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700">No comments yet</p>
              <p className="text-xs text-slate-500 mt-1">Be the first to start the conversation.</p>
            </div>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="flex items-start gap-3">
                <Avatar src={c.authorAvatar} name={c.authorName} size="sm" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span className="font-semibold text-slate-900 truncate">{c.authorName}</span>
                    <span>@{c.authorHandle}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(c.createdAt)}</span>
                  </div>
                  <p className="text-sm text-slate-800 mt-0.5 break-words">{c.text}</p>
                </div>
              </div>
            ))
          )}
        </div>

        {sendError && (
          <div className="mx-4 mb-2 px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {sendError}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-slate-100 flex items-center gap-2 pb-safe"
        >
          <input
            type="text"
            value={text}
            onChange={(e) => {
              setSendError(null);
              setText(e.target.value);
            }}
            maxLength={500}
            placeholder="Write a comment..."
            className="flex-1 min-h-[44px] px-4 rounded-2xl bg-slate-100 focus:bg-white border border-transparent focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            aria-label="Send comment"
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center disabled:opacity-50 cursor-pointer transition-colors"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>
      </div>
    </div>
  );
}
