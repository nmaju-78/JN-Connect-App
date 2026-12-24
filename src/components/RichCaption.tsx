import React from 'react';
import { sanitizeHandle } from '../lib/validation';

const TOKEN_REGEX = /(#[A-Za-z0-9_]{2,40}|@[A-Za-z0-9_]{3,24})/g;

export function extractHashtags(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/#[A-Za-z0-9_]{2,40}/g) || [];
  const unique = new Set<string>();
  matches.forEach((m) => unique.add(m.toLowerCase()));
  return Array.from(unique);
}

export function extractMentionHandles(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/@[A-Za-z0-9_]{3,24}/g) || [];
  const unique = new Set<string>();
  matches.forEach((m) => {
    const clean = sanitizeHandle(m.slice(1));
    if (clean.length >= 3) unique.add(clean);
  });
  return Array.from(unique);
}

interface RichCaptionProps {
  text: string;
  className?: string;
  linkClassName?: string;
  onClickHashtag?: (hashtag: string) => void;
  onClickMention?: (handle: string) => void;
}

export function RichCaption({
  text,
  className = '',
  linkClassName = 'text-emerald-700 hover:underline font-semibold',
  onClickHashtag,
  onClickMention,
}: RichCaptionProps) {
  if (!text) return null;

  const parts = text.split(TOKEN_REGEX);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (part.startsWith('#') && part.length >= 3) {
          const normalizedTag = part.toLowerCase();
          if (onClickHashtag) {
            return (
              <button
                key={`${idx}_${part}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClickHashtag(normalizedTag);
                }}
                className={`inline cursor-pointer ${linkClassName}`}
              >
                {part}
              </button>
            );
          }
          return (
            <span key={`${idx}_${part}`} className={linkClassName}>
              {part}
            </span>
          );
        }

        if (part.startsWith('@') && part.length >= 4) {
          const cleanHandle = sanitizeHandle(part.slice(1));
          if (cleanHandle.length >= 3 && onClickMention) {
            return (
              <button
                key={`${idx}_${part}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClickMention(cleanHandle);
                }}
                className={`inline cursor-pointer ${linkClassName}`}
              >
                {part}
              </button>
            );
          }
          return (
            <span key={`${idx}_${part}`} className={linkClassName}>
              {part}
            </span>
          );
        }

        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
}
