import React, { useEffect, useState } from 'react';
import {
  BarChart2,
  Check,
  Film,
  Flag,
  Loader2,
  Repeat2,
  X,
} from 'lucide-react';
import { POST_REPORT_REASONS, VALIDATION } from '../lib/validation';
import type { Post, PostReportReason } from '../types';
import { Avatar } from './Avatar';
import { RichCaption } from './RichCaption';

export function PostPollCard({
  post,
  votedOptionIndex,
  onVote,
}: {
  post: Post;
  votedOptionIndex?: number;
  onVote?: (postId: string, optionIndex: number) => Promise<void>;
}) {
  const [votingIdx, setVotingIdx] = useState<number | null>(null);
  const options = post.pollOptions || [];
  if (!post.pollQuestion || options.length < 2) return null;

  const counts = options.map((_, idx) => Math.max(0, Number(post.pollCounts?.[String(idx)] || 0)));
  const totalVotes = counts.reduce((sum, n) => sum + n, 0);
  const hasVoted = votedOptionIndex !== undefined && votedOptionIndex >= 0;

  const handleSelect = async (idx: number) => {
    if (!onVote || votingIdx !== null || votedOptionIndex === idx) return;
    setVotingIdx(idx);
    try {
      await onVote(post.id, idx);
    } finally {
      setVotingIdx(null);
    }
  };

  return (
    <div className="mx-4 mb-3 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-bold text-slate-900 leading-snug">{post.pollQuestion}</p>
        <BarChart2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
      </div>

      <div className="space-y-2">
        {options.map((opt, idx) => {
          const count = counts[idx] || 0;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const isSelected = votedOptionIndex === idx;
          const showBars = hasVoted || totalVotes > 0;

          return (
            <button
              key={idx}
              type="button"
              disabled={!onVote || votingIdx !== null}
              onClick={() => void handleSelect(idx)}
              className={`relative w-full min-h-[40px] rounded-xl border text-left overflow-hidden transition-colors cursor-pointer disabled:cursor-default ${
                isSelected
                  ? 'border-emerald-600 bg-white'
                  : 'border-slate-200 bg-white hover:border-emerald-300'
              }`}
            >
              {showBars && (
                <div
                  className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                    isSelected ? 'bg-emerald-500/18' : 'bg-slate-200/65'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                />
              )}
              <div className="relative px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span
                  className={`font-semibold truncate flex items-center gap-1.5 ${
                    isSelected ? 'text-emerald-800' : 'text-slate-800'
                  }`}
                >
                  {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                  <span className="truncate">{opt}</span>
                </span>
                {showBars && (
                  <span className="font-mono-num font-bold text-slate-600 shrink-0">
                    {pct}% ({count})
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-slate-500 font-medium">
        <span className="font-mono-num">{totalVotes}</span> {totalVotes === 1 ? 'vote' : 'votes'}
        {hasVoted ? ' · Tap another option to change vote' : ' · Tap an option to vote'}
      </p>
    </div>
  );
}

export function RepostPreviewCard({
  post,
  onClickAuthor,
  onClickHashtag,
  onClickMention,
  onOpenPhoto,
}: {
  post: Post;
  onClickAuthor?: (uid: string, handle: string) => void;
  onClickHashtag?: (hashtag: string) => void;
  onClickMention?: (handle: string) => void;
  onOpenPhoto?: (url: string, caption: string, authorName: string) => void;
}) {
  if (!post.repostOfId) return null;
  const origName = post.repostAuthorName || 'JN Member';
  const origHandle = post.repostAuthorHandle || 'member';
  const origAvatar = post.repostAuthorAvatar || '';
  const origCaption = post.repostCaption || '';
  const origMediaType = post.repostMediaType || 'text';
  const origMediaUrl = post.repostMediaUrl || '';

  return (
    <div className="mx-4 mb-3 rounded-2xl border border-slate-200 bg-slate-50/75 overflow-hidden">
      <div className="p-3 space-y-2">
        <button
          type="button"
          onClick={() => onClickAuthor?.(post.repostAuthorUid || '', origHandle)}
          className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
        >
          <Avatar src={origAvatar} name={origName} size="xs" />
          <div className="min-w-0 flex items-center gap-1.5 text-xs">
            <span className="font-bold text-slate-900 group-hover:underline truncate">
              {origName}
            </span>
            <span className="text-slate-500 truncate">@{origHandle}</span>
          </div>
        </button>

        {origCaption && (
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
            <RichCaption
              text={origCaption}
              onClickHashtag={onClickHashtag}
              onClickMention={onClickMention}
            />
          </p>
        )}
      </div>

      {origMediaType === 'photo' && origMediaUrl && (
        <button
          type="button"
          onClick={() => onOpenPhoto?.(origMediaUrl, origCaption, origName)}
          className="block w-full bg-slate-200 max-h-64 overflow-hidden cursor-pointer"
        >
          <img
            src={origMediaUrl}
            alt={origCaption || origName}
            referrerPolicy="no-referrer"
            className="w-full max-h-64 object-cover"
          />
        </button>
      )}

      {origMediaType === 'video' && origMediaUrl && (
        <div className="px-3 pb-3">
          <div className="rounded-xl bg-slate-900 text-white px-3 py-2 flex items-center gap-2 text-xs font-semibold">
            <Film className="w-4 h-4 text-rose-400 shrink-0" />
            <span>Original Video Reel</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function EditPostModal({
  post,
  onClose,
  onSave,
}: {
  post: Post | null;
  onClose: () => void;
  onSave: (postId: string, caption: string) => Promise<void>;
}) {
  const [caption, setCaption] = useState(post?.caption || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCaption(post?.caption || '');
    setError(null);
    setSaving(false);
  }, [post]);

  if (!post) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(post.id, caption);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save post.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden pb-safe">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900">Edit Post</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <textarea
            rows={4}
            maxLength={VALIDATION.CAPTION_MAX}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Update your post caption..."
            className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900 resize-none"
          />

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function RepostModal({
  post,
  onClose,
  onRepost,
}: {
  post: Post | null;
  onClose: () => void;
  onRepost: (sourcePost: Post, quoteText: string) => Promise<void>;
}) {
  const [quoteText, setQuoteText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQuoteText('');
    setError(null);
    setSubmitting(false);
  }, [post]);

  if (!post) return null;

  const submitRepost = async (withQuote: boolean) => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onRepost(post, withQuote ? quoteText : '');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to repost right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden pb-safe">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Repeat2 className="w-4 h-4 text-emerald-700" />
            <h3 className="font-display text-base font-bold text-slate-900">Repost to Feed</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close repost modal"
            className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          <textarea
            rows={3}
            maxLength={VALIDATION.CAPTION_MAX}
            value={quoteText}
            onChange={(e) => setQuoteText(e.target.value)}
            placeholder="Add your thoughts (optional)..."
            className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-sm text-slate-900 resize-none"
          />

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <Avatar
                src={post.pageAvatar || post.authorAvatar}
                name={post.pageName || post.authorName}
                size="xs"
              />
              <span className="text-xs font-bold text-slate-900 truncate">
                {post.pageName || post.authorName}
              </span>
              <span className="text-xs text-slate-500 truncate">
                @{post.pageHandle || post.authorHandle}
              </span>
            </div>
            {(post.caption || post.repostCaption || post.pollQuestion) && (
              <p className="text-xs text-slate-600 line-clamp-3">
                {post.caption || post.repostCaption || post.pollQuestion}
              </p>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submitRepost(false)}
              className="min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Repeat2 className="w-4 h-4 text-emerald-700" />
              <span>Quick Repost</span>
            </button>
            <button
              type="button"
              disabled={submitting || !quoteText.trim()}
              onClick={() => void submitRepost(true)}
              className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Quote Post</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReportPostModal({
  post,
  onClose,
  onSubmit,
}: {
  post: Post | null;
  onClose: () => void;
  onSubmit: (post: Post, reason: PostReportReason, details: string) => Promise<void>;
}) {
  const [reason, setReason] = useState<PostReportReason>(POST_REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason(POST_REPORT_REASONS[0]);
    setDetails('');
    setSubmitting(false);
    setSubmitted(false);
    setError(null);
  }, [post]);

  if (!post) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(post, reason, details);
      setSubmitted(true);
      window.setTimeout(() => onClose(), 1100);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden pb-safe">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-rose-600" />
            <h3 className="font-display text-base font-bold text-slate-900">Report Post</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report modal"
            className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submitted ? (
          <div className="p-6 text-center space-y-2">
            <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
              <Check className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold text-slate-900">Report submitted</p>
            <p className="text-xs text-slate-500">
              Thank you for helping keep JN CONNECT safe.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
            <div className="space-y-2">
              {POST_REPORT_REASONS.map((item) => (
                <label
                  key={item}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                    reason === item
                      ? 'border-emerald-600 bg-emerald-50/50 text-emerald-900'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="reportReason"
                    checked={reason === item}
                    onChange={() => setReason(item)}
                    className="accent-emerald-600"
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>

            <textarea
              rows={2}
              maxLength={VALIDATION.REPORT_DETAILS_MAX}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Extra details (optional)..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 resize-none focus:outline-none focus:border-emerald-600"
            />

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{submitting ? 'Submitting...' : 'Submit Report'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
