import React, { useMemo, useRef, useState } from 'react';
import { CornerDownRight, Heart, Loader2, Reply, Send, Trash2, X } from 'lucide-react';
import { usePostComments } from '../hooks/useSocialData';
import { formatRelativeTime } from '../lib/validation';
import type { PostComment } from '../types';
import { Avatar } from './Avatar';
import { RichCaption } from './RichCaption';

interface CommentsSheetProps {
  postId: string | null;
  postAuthorName?: string;
  postAuthorUid?: string;
  currentUid?: string;
  onClose: () => void;
  onAddComment: (
    postId: string,
    text: string,
    replyTo?: { id: string; authorName: string }
  ) => Promise<string | void>;
  onToggleCommentLike?: (postId: string, commentId: string) => Promise<boolean>;
  onDeleteComment?: (postId: string, commentId: string) => Promise<void>;
  onClickHashtag?: (hashtag: string) => void;
  onClickMention?: (handle: string) => void;
}

export function CommentsSheet({
  postId,
  postAuthorName,
  postAuthorUid,
  currentUid,
  onClose,
  onAddComment,
  onToggleCommentLike,
  onDeleteComment,
  onClickHashtag,
  onClickMention,
}: CommentsSheetProps) {
  const { comments, likedCommentIds, setLikedCommentIds, loading, error: loadError } =
    usePostComments(postId, currentUid);
  const [text, setText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{
    id: string;
    authorName: string;
    authorHandle: string;
  } | null>(null);
  const [sending, setSending] = useState(false);
  const [busyLikeId, setBusyLikeId] = useState<string | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const orderedComments = useMemo(() => {
    const byId = new Map<string, PostComment>();
    comments.forEach((c) => byId.set(c.id, c));
    const topLevel: PostComment[] = [];
    const repliesByParent = new Map<string, PostComment[]>();

    comments.forEach((c) => {
      if (c.replyToId && byId.has(c.replyToId)) {
        const list = repliesByParent.get(c.replyToId) || [];
        list.push(c);
        repliesByParent.set(c.replyToId, list);
      } else {
        topLevel.push(c);
      }
    });

    const flattened: Array<{ comment: PostComment; isReply: boolean }> = [];
    topLevel.forEach((parent) => {
      flattened.push({ comment: parent, isReply: false });
      const children = repliesByParent.get(parent.id) || [];
      children.forEach((child) => flattened.push({ comment: child, isReply: true }));
    });
    return flattened;
  }, [comments]);

  if (!postId) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setSendError(null);
    try {
      await onAddComment(
        postId,
        text,
        replyTarget ? { id: replyTarget.id, authorName: replyTarget.authorName } : undefined
      );
      setText('');
      setReplyTarget(null);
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

  const handleLikeClick = async (comment: PostComment) => {
    if (!onToggleCommentLike || busyLikeId) return;
    setBusyLikeId(comment.id);
    const wasLiked = likedCommentIds.has(comment.id);
    setLikedCommentIds((prev) => {
      const next = new Set(prev);
      if (wasLiked) next.delete(comment.id);
      else next.add(comment.id);
      return next;
    });
    try {
      const nowLiked = await onToggleCommentLike(postId, comment.id);
      setLikedCommentIds((prev) => {
        const next = new Set(prev);
        if (nowLiked) next.add(comment.id);
        else next.delete(comment.id);
        return next;
      });
    } catch {
      setLikedCommentIds((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.add(comment.id);
        else next.delete(comment.id);
        return next;
      });
    } finally {
      setBusyLikeId(null);
    }
  };

  const handleDeleteClick = async (commentId: string) => {
    if (!onDeleteComment || busyDeleteId) return;
    setBusyDeleteId(commentId);
    try {
      await onDeleteComment(postId, commentId);
    } finally {
      setBusyDeleteId(null);
    }
  };

  const startReply = (c: PostComment) => {
    const rootId = c.replyToId || c.id;
    setReplyTarget({
      id: rootId,
      authorName: c.authorName,
      authorHandle: c.authorHandle,
    });
    if (!text.toLowerCase().includes(`@${c.authorHandle.toLowerCase()}`)) {
      setText((prev) => (prev.trim() ? prev : `@${c.authorHandle} `));
    }
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl flex flex-col max-h-[84vh] shadow-xl">
        <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Comments ({comments.length})
            </h3>
            {postAuthorName && (
              <p className="text-xs text-slate-500">On {postAuthorName}&rsquo;s post</p>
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

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
          {loading ? (
            <div className="py-10 flex items-center justify-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : loadError ? (
            <div className="py-8 text-center">
              <p className="text-xs text-rose-700 font-medium">{loadError}</p>
            </div>
          ) : orderedComments.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700">No comments yet</p>
              <p className="text-xs text-slate-500 mt-1">Be the first to start the conversation.</p>
            </div>
          ) : (
            orderedComments.map(({ comment: c, isReply }) => {
              const liked = likedCommentIds.has(c.id);
              const likesCount = Math.max(0, c.likesCount || 0);
              const canDelete =
                Boolean(onDeleteComment) &&
                Boolean(currentUid) &&
                (c.authorUid === currentUid || postAuthorUid === currentUid);

              return (
                <div
                  key={c.id}
                  className={`flex items-start gap-2.5 ${isReply ? 'pl-8 border-l-2 border-slate-100 ml-3' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onClickMention?.(c.authorHandle)}
                    className="shrink-0 cursor-pointer"
                  >
                    <Avatar src={c.authorAvatar} name={c.authorName} size="sm" />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onClickMention?.(c.authorHandle)}
                        className="font-semibold text-slate-900 hover:underline truncate cursor-pointer"
                      >
                        {c.authorName}
                      </button>
                      <span>@{c.authorHandle}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(c.createdAt)}</span>
                      {c.replyToAuthorName && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-700 font-medium">
                          <CornerDownRight className="w-3 h-3" />
                          <span>{c.replyToAuthorName}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-slate-800 mt-0.5 break-words leading-relaxed">
                      <RichCaption
                        text={c.text}
                        onClickHashtag={(tag) => {
                          onClickHashtag?.(tag);
                          onClose();
                        }}
                        onClickMention={(handle) => {
                          onClickMention?.(handle);
                          onClose();
                        }}
                      />
                    </p>
                    <div className="flex items-center gap-3 mt-1.5">
                      {onToggleCommentLike && (
                        <button
                          type="button"
                          disabled={busyLikeId === c.id}
                          onClick={() => void handleLikeClick(c)}
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                            liked ? 'text-rose-600' : 'text-slate-500 hover:text-rose-600'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-current' : ''}`} />
                          <span>{likesCount > 0 ? likesCount : 'Like'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startReply(c)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
                      >
                        <Reply className="w-3.5 h-3.5" />
                        <span>Reply</span>
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          disabled={busyDeleteId === c.id}
                          onClick={() => void handleDeleteClick(c.id)}
                          aria-label="Delete comment"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          {busyDeleteId === c.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Trash2 className="w-3 h-3" />
                          )}
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {sendError && (
          <div className="mx-4 mb-2 px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {sendError}
          </div>
        )}

        <div className="border-t border-slate-100 pb-safe">
          {replyTarget && (
            <div className="px-4 pt-2.5 flex items-center justify-between text-xs text-emerald-800 bg-emerald-50/70 py-1.5">
              <span>
                Replying to <strong>{replyTarget.authorName}</strong> (@{replyTarget.authorHandle})
              </span>
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                className="text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
          <form onSubmit={handleSubmit} className="p-4 flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => {
                setSendError(null);
                setText(e.target.value);
              }}
              maxLength={500}
              placeholder={
                replyTarget ? `Reply to ${replyTarget.authorName}...` : 'Write a comment...'
              }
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
    </div>
  );
}
