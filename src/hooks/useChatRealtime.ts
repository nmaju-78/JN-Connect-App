import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from '../firebase';

export type ChatCallMode = 'audio' | 'video';

export interface ChatCallEvent {
  type:
    | 'call-invite'
    | 'call-accept'
    | 'call-decline'
    | 'call-busy'
    | 'call-end'
    | 'call-unavailable'
    | 'call-offer'
    | 'call-answer'
    | 'call-ice'
    | 'call-media-state'
    | 'call-frame'
    | 'call-audio';
  callId?: string;
  fromUid?: string;
  targetUid?: string;
  callMode?: ChatCallMode;
  conversationId?: string;
  callerName?: string;
  callerHandle?: string;
  callerAvatar?: string;
  reason?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  audioEnabled?: boolean;
  videoEnabled?: boolean;
  data?: string;
  sampleRate?: number;
}

export function useChatRealtime(uid: string | null) {
  const [onlineUids, setOnlineUids] = useState<Set<string>>(() => new Set());
  const [typingByConv, setTypingByConv] = useState<Record<string, boolean>>({});
  const [liveReadByConv, setLiveReadByConv] = useState<Record<string, number>>({});

  const wsRef = useRef<WebSocket | null>(null);
  const typingTimersRef = useRef<Record<string, number>>({});
  const callListenersRef = useRef<Set<(ev: ChatCallEvent) => void>>(new Set());

  useEffect(() => {
    if (!uid) {
      wsRef.current?.close();
      wsRef.current = null;
      setOnlineUids(new Set());
      setTypingByConv({});
      setLiveReadByConv({});
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;

    const connect = async () => {
      const user = auth.currentUser;
      if (!user || cancelled) return;
      let idToken = '';
      try {
        idToken = await user.getIdToken();
      } catch {
        return;
      }
      if (!idToken || cancelled) return;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/chat`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'auth', idToken }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data || '{}')) as ChatCallEvent & {
            onlineUids?: string[];
            conversationId?: string;
            uid?: string;
            isTyping?: boolean;
            readAtMs?: number;
          };

          if ((msg.type === ('auth-ok' as never) || msg.type === ('presence' as never)) && Array.isArray(msg.onlineUids)) {
            setOnlineUids(new Set(msg.onlineUids));
          } else if (msg.type === ('typing' as never) && msg.conversationId && msg.uid !== uid) {
            const convId = msg.conversationId;
            const isTyping = Boolean(msg.isTyping);
            if (typingTimersRef.current[convId]) {
              window.clearTimeout(typingTimersRef.current[convId]);
              delete typingTimersRef.current[convId];
            }
            setTypingByConv((prev) => ({ ...prev, [convId]: isTyping }));
            if (isTyping) {
              typingTimersRef.current[convId] = window.setTimeout(() => {
                setTypingByConv((prev) => ({ ...prev, [convId]: false }));
              }, 4500);
            }
          } else if (msg.type === ('read' as never) && msg.conversationId && msg.uid !== uid) {
            const convId = msg.conversationId;
            const readAt = typeof msg.readAtMs === 'number' ? msg.readAtMs : Date.now();
            setLiveReadByConv((prev) => ({ ...prev, [convId]: readAt }));
          } else if (typeof msg.type === 'string' && msg.type.startsWith('call-')) {
            callListenersRef.current.forEach((listener) => listener(msg));
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (!cancelled) {
          reconnectTimer = window.setTimeout(() => {
            void connect();
          }, 3500);
        }
      };
    };

    void connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      Object.values(typingTimersRef.current).forEach((t) => window.clearTimeout(t));
      typingTimersRef.current = {};
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [uid]);

  const sendTyping = useCallback((targetUid: string, conversationId: string, isTyping: boolean) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'typing', targetUid, conversationId, isTyping }));
  }, []);

  const sendReadPing = useCallback((targetUid: string, conversationId: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'read', targetUid, conversationId }));
  }, []);

  const sendCallSignal = useCallback(
    (payload: Record<string, unknown> & { type: ChatCallEvent['type']; targetUid: string; callId: string }) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(payload));
      return true;
    },
    []
  );

  const subscribeCallEvents = useCallback((listener: (ev: ChatCallEvent) => void) => {
    callListenersRef.current.add(listener);
    return () => {
      callListenersRef.current.delete(listener);
    };
  }, []);

  return {
    onlineUids,
    typingByConv,
    liveReadByConv,
    sendTyping,
    sendReadPing,
    sendCallSignal,
    subscribeCallEvents,
  };
}
