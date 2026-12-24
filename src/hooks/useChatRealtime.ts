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
  mode?: ChatCallMode;
  conversationId?: string;
  callerName?: string;
  fromName?: string;
  callerHandle?: string;
  fromHandle?: string;
  callerAvatar?: string;
  fromAvatar?: string;
  reason?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  audioEnabled?: boolean;
  micOn?: boolean;
  videoEnabled?: boolean;
  cameraOn?: boolean;
  data?: string;
  sampleRate?: number;
}

type OutboundCallPayload = Record<string, unknown> & {
  type: ChatCallEvent['type'];
  targetUid: string;
  callId: string;
};

export function useChatRealtime(uid: string | null) {
  const [onlineUids, setOnlineUids] = useState<Set<string>>(() => new Set());
  const [lastSeenByUid, setLastSeenByUid] = useState<Record<string, number>>({});
  const [wsConnected, setWsConnected] = useState(false);
  const [typingByConv, setTypingByConv] = useState<Record<string, boolean>>({});
  const [liveReadByConv, setLiveReadByConv] = useState<Record<string, number>>({});

  const wsRef = useRef<WebSocket | null>(null);
  const authedRef = useRef(false);
  const typingTimersRef = useRef<Record<string, number>>({});
  const callListenersRef = useRef<Set<(ev: ChatCallEvent) => void>>(new Set());
  const pendingSignalsRef = useRef<OutboundCallPayload[]>([]);

  useEffect(() => {
    if (!uid) {
      wsRef.current?.close();
      wsRef.current = null;
      authedRef.current = false;
      pendingSignalsRef.current = [];
      setWsConnected(false);
      setOnlineUids(new Set());
      setLastSeenByUid({});
      setTypingByConv({});
      setLiveReadByConv({});
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = async () => {
      const user = auth.currentUser;
      if (!user || cancelled) return;
      let idToken = '';
      try {
        idToken = await user.getIdToken();
      } catch {
        if (!cancelled) {
          reconnectTimer = window.setTimeout(() => void connect(), 3000);
        }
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
            lastSeenByUid?: Record<string, number>;
            conversationId?: string;
            uid?: string;
            isTyping?: boolean;
            readAtMs?: number;
          };

          if (msg.type === ('pong' as never)) {
            return;
          }

          if (msg.type === ('auth-ok' as never)) {
            authedRef.current = true;
            setWsConnected(true);
            if (Array.isArray(msg.onlineUids)) {
              setOnlineUids(new Set(msg.onlineUids));
            }
            if (msg.lastSeenByUid && typeof msg.lastSeenByUid === 'object') {
              setLastSeenByUid(msg.lastSeenByUid);
            }
            // Flush any queued call signals sent right before socket finished authenticating
            const queued = pendingSignalsRef.current.splice(0, 12);
            for (const item of queued) {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify(item));
              }
            }
          } else if (msg.type === ('presence' as never) && Array.isArray(msg.onlineUids)) {
            setOnlineUids(new Set(msg.onlineUids));
            if (msg.lastSeenByUid && typeof msg.lastSeenByUid === 'object') {
              setLastSeenByUid(msg.lastSeenByUid);
            }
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
            const normalized: ChatCallEvent = {
              ...msg,
              callMode: msg.callMode === 'video' || msg.mode === 'video' ? 'video' : 'audio',
              mode: msg.callMode === 'video' || msg.mode === 'video' ? 'video' : 'audio',
              callerName: msg.callerName || msg.fromName,
              callerHandle: msg.callerHandle || msg.fromHandle,
              callerAvatar: msg.callerAvatar || msg.fromAvatar,
              audioEnabled: msg.audioEnabled !== undefined ? msg.audioEnabled : msg.micOn,
              videoEnabled: msg.videoEnabled !== undefined ? msg.videoEnabled : msg.cameraOn,
            };
            callListenersRef.current.forEach((listener) => listener(normalized));
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      ws.onerror = () => {
        // Close triggers reconnect below
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
          authedRef.current = false;
          setWsConnected(false);
        }
        if (!cancelled) {
          reconnectTimer = window.setTimeout(() => {
            void connect();
          }, 2000);
        }
      };
    };

    void connect();

    pingTimer = window.setInterval(() => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && authedRef.current) {
        ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 20_000);

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      Object.values(typingTimersRef.current).forEach((t) => window.clearTimeout(t));
      typingTimersRef.current = {};
      authedRef.current = false;
      setWsConnected(false);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [uid]);

  const sendTyping = useCallback((targetUid: string, conversationId: string, isTyping: boolean) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !authedRef.current) return;
    ws.send(JSON.stringify({ type: 'typing', targetUid, conversationId, isTyping }));
  }, []);

  const sendReadPing = useCallback((targetUid: string, conversationId: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !authedRef.current) return;
    ws.send(JSON.stringify({ type: 'read', targetUid, conversationId }));
  }, []);

  const sendCallSignal = useCallback((payload: OutboundCallPayload) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && authedRef.current) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    // Queue important signaling events briefly while socket connects/authenticates
    if (
      payload.type === 'call-invite' ||
      payload.type === 'call-accept' ||
      payload.type === 'call-decline' ||
      payload.type === 'call-end' ||
      payload.type === 'call-offer' ||
      payload.type === 'call-answer'
    ) {
      if (pendingSignalsRef.current.length < 16) {
        pendingSignalsRef.current.push(payload);
      }
      return true;
    }
    return false;
  }, []);

  const subscribeCallEvents = useCallback((listener: (ev: ChatCallEvent) => void) => {
    callListenersRef.current.add(listener);
    return () => {
      callListenersRef.current.delete(listener);
    };
  }, []);

  return {
    onlineUids,
    lastSeenByUid,
    wsConnected,
    typingByConv,
    liveReadByConv,
    sendTyping,
    sendReadPing,
    sendCallSignal,
    subscribeCallEvents,
  };
}
