import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ChatCallEvent, ChatCallMode } from '../hooks/useChatRealtime';
import type { PublicProfile } from '../types';
import { Avatar } from './Avatar';

export interface ActiveCallSession {
  callId: string;
  peer: PublicProfile;
  mode: ChatCallMode;
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connecting' | 'connected';
}

interface CallOverlayProps {
  currentUser: PublicProfile;
  call: ActiveCallSession | null;
  incomingCall: ActiveCallSession | null;
  onAcceptIncoming: () => void;
  onDeclineIncoming: () => void;
  onUpdateStatus: (status: ActiveCallSession['status']) => void;
  onEndCall: (outcome: 'completed' | 'missed' | 'declined' | 'unavailable', durationSec: number) => void;
  sendCallSignal: (
    payload: Record<string, unknown> & { type: ChatCallEvent['type']; targetUid: string; callId: string }
  ) => boolean;
  subscribeCallEvents: (listener: (ev: ChatCallEvent) => void) => () => void;
}

function formatCallDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function float32ToPcm16Base64(samples: Float32Array, inputRate: number, targetRate = 8000): string {
  const ratio = Math.max(1, inputRate / targetRate);
  const outLen = Math.max(1, Math.floor(samples.length / ratio));
  const bytes = new Uint8Array(outLen * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < outLen; i += 1) {
    const srcIdx = Math.min(samples.length - 1, Math.floor(i * ratio));
    const clamped = Math.max(-1, Math.min(1, samples[srcIdx]));
    view.setInt16(i * 2, Math.round(clamped * 32767), true);
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function CallOverlay({
  call,
  incomingCall,
  onAcceptIncoming,
  onDeclineIncoming,
  onUpdateStatus,
  onEndCall,
  sendCallSignal,
  subscribeCallEvents,
}: CallOverlayProps) {
  const active = call;
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(call?.mode === 'video');
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [peerMicEnabled, setPeerMicEnabled] = useState(true);
  const [peerCamEnabled, setPeerCamEnabled] = useState(false);
  const [remoteFrameUrl, setRemoteFrameUrl] = useState<string | null>(null);
  const [rtcConnected, setRtcConnected] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef(0);
  const micEnabledRef = useRef(true);
  const camEnabledRef = useRef(false);
  const speakerEnabledRef = useRef(true);
  const elapsedRef = useRef(0);
  const rtcConnectedRef = useRef(false);
  const ringToneTimerRef = useRef<number | null>(null);
  const onUpdateStatusRef = useRef(onUpdateStatus);
  const onEndCallRef = useRef(onEndCall);
  useEffect(() => {
    onUpdateStatusRef.current = onUpdateStatus;
    onEndCallRef.current = onEndCall;
  }, [onUpdateStatus, onEndCall]);

  useEffect(() => {
    micEnabledRef.current = micEnabled;
  }, [micEnabled]);

  useEffect(() => {
    camEnabledRef.current = camEnabled;
  }, [camEnabled]);

  useEffect(() => {
    speakerEnabledRef.current = speakerEnabled;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = !speakerEnabled;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = !speakerEnabled;
    }
  }, [speakerEnabled]);

  useEffect(() => {
    rtcConnectedRef.current = rtcConnected;
  }, [rtcConnected]);

  // Subtle audible ring chime while ringing (incoming or outgoing)
  useEffect(() => {
    const isRinging = Boolean(incomingCall) || call?.status === 'ringing';
    if (!isRinging) {
      if (ringToneTimerRef.current) {
        window.clearInterval(ringToneTimerRef.current);
        ringToneTimerRef.current = null;
      }
      return;
    }

    const playChime = () => {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(incomingCall ? 523.25 : 440, now);
        osc.frequency.setValueAtTime(incomingCall ? 659.25 : 554.37, now + 0.16);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.58);
        window.setTimeout(() => void ctx.close().catch(() => undefined), 700);
      } catch {
        // Autoplay audio blocked before gesture
      }
    };

    playChime();
    ringToneTimerRef.current = window.setInterval(playChime, 2600);
    return () => {
      if (ringToneTimerRef.current) {
        window.clearInterval(ringToneTimerRef.current);
        ringToneTimerRef.current = null;
      }
    };
  }, [incomingCall, call?.status]);

  // Reset per-call state when a new active call begins
  useEffect(() => {
    if (!active) {
      setElapsedSec(0);
      elapsedRef.current = 0;
      setRemoteFrameUrl(null);
      setRtcConnected(false);
      setMediaNotice(null);
      return;
    }
    setMicEnabled(true);
    setCamEnabled(active.mode === 'video');
    setPeerMicEnabled(true);
    setPeerCamEnabled(active.mode === 'video');
    setRemoteFrameUrl(null);
    setRtcConnected(false);
    setMediaNotice(null);
  }, [active?.callId]);

  // Call duration timer while connected
  useEffect(() => {
    if (!active || active.status !== 'connected') return;
    const t = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        elapsedRef.current = next;
        return next;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [active?.callId, active?.status]);

  // Play incoming PCM16 audio fallback chunk (Web ↔ Android compatibility)
  const playIncomingPcmChunk = useCallback((b64: string, sampleRate: number) => {
    if (!speakerEnabledRef.current) return;
    try {
      const bin = atob(b64);
      const byteLen = bin.length;
      if (byteLen < 2) return;
      const bytes = new Uint8Array(byteLen);
      for (let i = 0; i < byteLen; i += 1) bytes[i] = bin.charCodeAt(i);
      const view = new DataView(bytes.buffer);
      const sampleCount = Math.floor(byteLen / 2);
      const floats = new Float32Array(sampleCount);
      for (let i = 0; i < sampleCount; i += 1) {
        floats[i] = view.getInt16(i * 2, true) / 32768;
      }

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
        playbackCtxRef.current = new AudioCtx();
        nextPlayTimeRef.current = 0;
      }
      const ctx = playbackCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      const buffer = ctx.createBuffer(1, sampleCount, sampleRate || 8000);
      buffer.copyToChannel(floats, 0);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      const startAt = Math.max(ctx.currentTime + 0.02, nextPlayTimeRef.current);
      src.start(startAt);
      nextPlayTimeRef.current = startAt + buffer.duration;
    } catch {
      // Ignore audio glitch
    }
  }, []);

  const activeStatusRef = useRef<ActiveCallSession['status']>('ringing');
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const acceptedRef = useRef(false);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);

  useEffect(() => {
    activeStatusRef.current = active?.status || 'ringing';
  }, [active?.status]);

  // Dedicated outgoing ring timeout — clears IMMEDIATELY when call status changes to connecting/connected
  useEffect(() => {
    if (!active || active.direction !== 'outgoing' || active.status !== 'ringing') {
      return;
    }
    const targetUid = active.peer.uid;
    const callId = active.callId;
    const timer = window.setTimeout(() => {
      sendCallSignal({
        type: 'call-end',
        targetUid,
        callId,
        reason: 'timeout',
      });
      onEndCallRef.current('missed', 0);
    }, 45_000);
    return () => window.clearTimeout(timer);
  }, [active?.callId, active?.direction, active?.peer.uid, active?.status, sendCallSignal]);

  // Main media + WebRTC + WebSocket fallback relay effect
  useEffect(() => {
    if (!active) return;

    let cancelled = false;
    let frameTimer: number | null = null;
    let captureCtx: AudioContext | null = null;
    let captureProc: ScriptProcessorNode | null = null;
    const targetUid = active.peer.uid;
    const callId = active.callId;
    pendingIceRef.current = [];
    pendingOfferRef.current = null;
    acceptedRef.current = active.direction === 'incoming' || active.status === 'connected';

    const cleanupMedia = () => {
      if (frameTimer !== null) window.clearInterval(frameTimer);
      try {
        captureProc?.disconnect();
      } catch {
        // Ignore
      }
      void captureCtx?.close().catch(() => undefined);
      pcRef.current?.close();
      pcRef.current = null;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      if (playbackCtxRef.current && playbackCtxRef.current.state !== 'closed') {
        void playbackCtxRef.current.close().catch(() => undefined);
      }
      playbackCtxRef.current = null;
    };

    const flushPendingIce = async (pc: RTCPeerConnection) => {
      if (!pc.remoteDescription) return;
      const queued = pendingIceRef.current.splice(0, 40);
      for (const cand of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // Ignore stale ICE
        }
      }
    };

    const createOfferAndSend = async (pc: RTCPeerConnection) => {
      if (cancelled || pc.signalingState !== 'stable') return;
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: active.mode === 'video',
        });
        await pc.setLocalDescription(offer);
        sendCallSignal({
          type: 'call-offer',
          targetUid,
          callId,
          sdp: offer,
        });
      } catch {
        // Relay fallback continues automatically
      }
    };

    const handleIncomingOffer = async (pc: RTCPeerConnection, sdp: RTCSessionDescriptionInit) => {
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushPendingIce(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendCallSignal({
          type: 'call-answer',
          targetUid,
          callId,
          sdp: answer,
        });
      } catch {
        // Relay fallback active
      }
    };

    const ensurePeerConnection = () => {
      if (pcRef.current) return pcRef.current;
      if (typeof RTCPeerConnection === 'undefined') return null;
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
        ],
      });
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendCallSignal({
            type: 'call-ice',
            targetUid,
            callId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };
      pc.ontrack = (ev) => {
        const remoteStream = ev.streams?.[0];
        if (!remoteStream) return;
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
          void remoteVideoRef.current.play().catch(() => undefined);
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          void remoteAudioRef.current.play().catch(() => undefined);
        }
      };
      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        setRtcConnected(st === 'connected');
      };
      pcRef.current = pc;
      return pc;
    };

    // Create PeerConnection IMMEDIATELY so early call-accept / call-offer / ICE are never dropped
    const initialPc = ensurePeerConnection();

    const startLocalDevices = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaNotice('Camera/mic unavailable in this browser context. Using audio/text relay.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: active.mode === 'video' ? { facingMode } : false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current && active.mode === 'video') {
          localVideoRef.current.srcObject = stream;
          void localVideoRef.current.play().catch(() => undefined);
        }

        const pc = ensurePeerConnection();
        if (pc) {
          const existingSenders = pc.getSenders();
          stream.getTracks().forEach((track) => {
            const already = existingSenders.find((s) => s.track?.kind === track.kind);
            if (already) {
              void already.replaceTrack(track).catch(() => undefined);
            } else {
              pc.addTrack(track, stream);
            }
          });
          // If caller's accept arrived before camera/mic finished loading, send offer now
          if (active.direction === 'outgoing' && acceptedRef.current) {
            void createOfferAndSend(pc);
          }
          // If callee's offer arrived before camera/mic finished loading, answer now
          if (active.direction === 'incoming' && pendingOfferRef.current) {
            const savedOffer = pendingOfferRef.current;
            pendingOfferRef.current = null;
            void handleIncomingOffer(pc, savedOffer);
          }
        }

        // Adaptive video frame relay (active once connected whenever WebRTC direct P2P isn't connected)
        if (active.mode === 'video') {
          const canvas = document.createElement('canvas');
          canvas.width = 320;
          canvas.height = 240;
          const ctx2d = canvas.getContext('2d');
          frameTimer = window.setInterval(() => {
            if (cancelled || activeStatusRef.current !== 'connected' || rtcConnectedRef.current || !camEnabledRef.current) return;
            const vid = localVideoRef.current;
            if (!vid || vid.readyState < 2 || !ctx2d) return;
            ctx2d.drawImage(vid, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.62);
            if (dataUrl.length < 220_000) {
              sendCallSignal({
                type: 'call-frame',
                targetUid,
                callId,
                data: dataUrl,
              });
            }
          }, 240);
        }

        // Adaptive 8kHz PCM16 audio relay (active once connected whenever WebRTC direct P2P isn't connected)
        try {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx && stream.getAudioTracks().length > 0) {
            captureCtx = new AudioCtx();
            if (captureCtx.state === 'suspended') {
              void captureCtx.resume().catch(() => undefined);
            }
            const source = captureCtx.createMediaStreamSource(stream);
            captureProc = captureCtx.createScriptProcessor(4096, 1, 1);
            let pcmAccum: number[] = [];
            const chunkSamplesTarget = Math.max(1600, Math.floor(captureCtx.sampleRate * 0.25));
            captureProc.onaudioprocess = (ev) => {
              if (cancelled || activeStatusRef.current !== 'connected' || rtcConnectedRef.current || !micEnabledRef.current) return;
              const ch = ev.inputBuffer.getChannelData(0);
              for (let i = 0; i < ch.length; i += 1) pcmAccum.push(ch[i]);
              if (pcmAccum.length >= chunkSamplesTarget) {
                const slice = new Float32Array(pcmAccum.splice(0, chunkSamplesTarget));
                const b64 = float32ToPcm16Base64(slice, captureCtx?.sampleRate || 48000, 8000);
                sendCallSignal({
                  type: 'call-audio',
                  targetUid,
                  callId,
                  data: b64,
                  sampleRate: 8000,
                });
              }
            };
            source.connect(captureProc);
            captureProc.connect(captureCtx.destination);
          }
        } catch {
          // AudioContext capture unavailable
        }
      } catch {
        setMediaNotice('Camera or microphone permission was blocked. Allow access to speak & stream video.');
        // Still allow negotiation so receive-only or relay call doesn't stall
        if (initialPc && active.direction === 'outgoing' && acceptedRef.current) {
          void createOfferAndSend(initialPc);
        }
        if (initialPc && active.direction === 'incoming' && pendingOfferRef.current) {
          const savedOffer = pendingOfferRef.current;
          pendingOfferRef.current = null;
          void handleIncomingOffer(initialPc, savedOffer);
        }
      }
    };

    const unsub = subscribeCallEvents(async (ev) => {
      if (cancelled || ev.callId !== callId || ev.fromUid !== targetUid) return;

      if (ev.type === 'call-accept') {
        acceptedRef.current = true;
        onUpdateStatusRef.current('connected');
        const pc = ensurePeerConnection();
        if (pc && active.direction === 'outgoing') {
          await createOfferAndSend(pc);
        }
      } else if (ev.type === 'call-decline' || ev.type === 'call-busy') {
        onEndCallRef.current('declined', elapsedRef.current);
      } else if (ev.type === 'call-end') {
        onEndCallRef.current(elapsedRef.current > 0 ? 'completed' : 'missed', elapsedRef.current);
      } else if (ev.type === 'call-unavailable') {
        onEndCallRef.current('unavailable', 0);
      } else if (ev.type === 'call-offer' && ev.sdp) {
        onUpdateStatusRef.current('connected');
        const pc = ensurePeerConnection();
        if (pc) {
          if (localStreamRef.current) {
            await handleIncomingOffer(pc, ev.sdp);
          } else {
            pendingOfferRef.current = ev.sdp;
            // Fallback in case local media takes >1.5s
            window.setTimeout(() => {
              if (!cancelled && pendingOfferRef.current && pcRef.current) {
                const sdp = pendingOfferRef.current;
                pendingOfferRef.current = null;
                void handleIncomingOffer(pcRef.current, sdp);
              }
            }, 1500);
          }
        }
      } else if (ev.type === 'call-answer' && ev.sdp) {
        onUpdateStatusRef.current('connected');
        const pc = ensurePeerConnection();
        if (pc) {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(ev.sdp));
            await flushPendingIce(pc);
          } catch {
            // Fallback active
          }
        }
      } else if (ev.type === 'call-ice' && ev.candidate) {
        const pc = ensurePeerConnection();
        if (pc) {
          if (pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(ev.candidate));
            } catch {
              // Ignore late ICE
            }
          } else if (pendingIceRef.current.length < 40) {
            pendingIceRef.current.push(ev.candidate);
          }
        }
      } else if (ev.type === 'call-media-state') {
        const mic = ev.audioEnabled !== undefined ? ev.audioEnabled : ev.micOn;
        const cam = ev.videoEnabled !== undefined ? ev.videoEnabled : ev.cameraOn;
        if (typeof mic === 'boolean') setPeerMicEnabled(mic);
        if (typeof cam === 'boolean') setPeerCamEnabled(cam);
      } else if (ev.type === 'call-frame' && ev.data) {
        if (activeStatusRef.current !== 'connected') onUpdateStatusRef.current('connected');
        setPeerCamEnabled(true);
        setRemoteFrameUrl(ev.data);
      } else if (ev.type === 'call-audio' && ev.data) {
        if (activeStatusRef.current !== 'connected') onUpdateStatusRef.current('connected');
        playIncomingPcmChunk(ev.data, ev.sampleRate || 8000);
      }
    });

    void startLocalDevices();

    return () => {
      cancelled = true;
      unsub();
      cleanupMedia();
    };
  }, [
    active?.callId,
    active?.direction,
    facingMode,
    playIncomingPcmChunk,
    sendCallSignal,
    subscribeCallEvents,
  ]);

  const toggleMic = () => {
    const next = !micEnabled;
    setMicEnabled(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    if (active) {
      sendCallSignal({
        type: 'call-media-state',
        targetUid: active.peer.uid,
        callId: active.callId,
        audioEnabled: next,
        videoEnabled: camEnabled,
      });
    }
  };

  const toggleCamera = () => {
    const next = !camEnabled;
    setCamEnabled(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    if (active) {
      sendCallSignal({
        type: 'call-media-state',
        targetUid: active.peer.uid,
        callId: active.callId,
        audioEnabled: micEnabled,
        videoEnabled: next,
      });
    }
  };

  const handleHangup = () => {
    if (!active) return;
    sendCallSignal({
      type: 'call-end',
      targetUid: active.peer.uid,
      callId: active.callId,
      reason: 'hangup',
    });
    onEndCall(elapsedSec > 0 ? 'completed' : 'missed', elapsedSec);
  };

  return (
    <>
      {/* Global Incoming Call Ring Modal */}
      {incomingCall && !active && (
        <div className="fixed inset-x-3 top-4 sm:left-auto sm:right-5 sm:w-96 z-50 rounded-3xl bg-slate-900 text-white border border-slate-700/80 shadow-2xl p-4 animate-in fade-in slide-in-from-top-3">
          <div className="flex items-center gap-3.5">
            <div className="relative shrink-0">
              <Avatar src={incomingCall.peer.avatarUrl} name={incomingCall.peer.displayName} size="md" />
              <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-400 animate-ping" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                {incomingCall.mode === 'video' ? <Video className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}
                <span>Incoming {incomingCall.mode === 'video' ? 'Video Call' : 'Voice Call'}</span>
              </p>
              <p className="font-display text-base font-bold truncate mt-0.5">{incomingCall.peer.displayName}</p>
              <p className="text-xs text-slate-400 truncate">@{incomingCall.peer.handle}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 mt-4">
            <button
              type="button"
              onClick={onDeclineIncoming}
              className="min-h-[44px] rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Decline</span>
            </button>
            <button
              type="button"
              onClick={onAcceptIncoming}
              className="min-h-[44px] rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {incomingCall.mode === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
              <span>Accept</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Audio / Video Call Stage */}
      {active && (
        <div className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col">
          <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

          {/* Header Bar */}
          <div className="px-4 py-3 flex items-center justify-between bg-black/40 backdrop-blur-md border-b border-white/10 pt-safe">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar src={active.peer.avatarUrl} name={active.peer.displayName} size="sm" />
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{active.peer.displayName}</p>
                <p className="text-xs text-emerald-400 font-medium flex items-center gap-1.5">
                  {active.status === 'connected' ? (
                    <>
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span className="font-mono-num">{formatCallDuration(elapsedSec)}</span>
                    </>
                  ) : (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>{active.status === 'ringing' ? 'Ringing...' : 'Connecting...'}</span>
                    </>
                  )}
                  {!peerMicEnabled && <span className="text-rose-300">· Muted</span>}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {active.mode === 'video' && (
                <button
                  type="button"
                  onClick={() => setFacingMode((f) => (f === 'user' ? 'environment' : 'user'))}
                  aria-label="Flip camera"
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setSpeakerEnabled((v) => !v)}
                aria-label={speakerEnabled ? 'Mute speaker' : 'Enable speaker'}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                {speakerEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-rose-400" />}
              </button>
            </div>
          </div>

          {/* Video / Audio Stage */}
          <div className="flex-1 relative overflow-hidden flex items-center justify-center bg-gradient-to-b from-slate-900 via-slate-950 to-black">
            {active.mode === 'video' ? (
              <>
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className={`w-full h-full object-cover ${rtcConnected ? 'block' : 'hidden'}`}
                />
                {!rtcConnected && remoteFrameUrl ? (
                  <img
                    src={remoteFrameUrl}
                    alt={active.peer.displayName}
                    className="w-full h-full object-cover"
                  />
                ) : !rtcConnected ? (
                  <div className="flex flex-col items-center text-center px-6">
                    <Avatar src={active.peer.avatarUrl} name={active.peer.displayName} size="lg" />
                    <p className="font-display text-xl font-bold mt-4">{active.peer.displayName}</p>
                    <p className="text-xs text-slate-400 mt-1">
                      {active.status === 'ringing'
                        ? 'Calling via JN Messenger...'
                        : peerCamEnabled
                        ? 'Starting video feed...'
                        : 'Peer camera is off'}
                    </p>
                  </div>
                ) : null}

                {/* Local Self PiP */}
                <div className="absolute right-4 bottom-4 w-28 sm:w-36 aspect-[3/4] rounded-2xl overflow-hidden bg-slate-900 border-2 border-white/25 shadow-xl flex items-center justify-center">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className={`w-full h-full object-cover ${camEnabled ? 'block' : 'hidden'}`}
                  />
                  {!camEnabled && (
                    <div className="flex flex-col items-center gap-1 text-slate-400">
                      <Camera className="w-5 h-5" />
                      <span className="text-[10px]">Camera Off</span>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center text-center px-6">
                <div className="relative">
                  <Avatar src={active.peer.avatarUrl} name={active.peer.displayName} size="lg" />
                  {active.status === 'connected' && (
                    <span className="absolute -inset-2 rounded-full border-2 border-emerald-400/50 animate-pulse pointer-events-none" />
                  )}
                </div>
                <p className="font-display text-2xl font-bold mt-5">{active.peer.displayName}</p>
                <p className="text-xs text-slate-400 mt-1">@{active.peer.handle}</p>
                <p className="mt-4 px-3.5 py-1.5 rounded-full bg-white/10 text-xs font-semibold text-emerald-300 font-mono-num">
                  {active.status === 'connected' ? `Voice Call · ${formatCallDuration(elapsedSec)}` : 'Calling...'}
                </p>
              </div>
            )}

            {mediaNotice && (
              <div className="absolute top-3 left-4 right-4 max-w-md mx-auto px-3.5 py-2 rounded-xl bg-amber-500/90 text-slate-950 text-xs font-semibold text-center">
                {mediaNotice}
              </div>
            )}
          </div>

          {/* Bottom Controls */}
          <div className="px-6 py-5 bg-black/70 backdrop-blur-md border-t border-white/10 flex items-center justify-center gap-5 pb-safe">
            <button
              type="button"
              onClick={toggleMic}
              aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
              className={`w-14 h-14 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                micEnabled ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-white text-slate-900'
              }`}
            >
              {micEnabled ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
            </button>

            {active.mode === 'video' && (
              <button
                type="button"
                onClick={toggleCamera}
                aria-label={camEnabled ? 'Turn off camera' : 'Turn on camera'}
                className={`w-14 h-14 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                  camEnabled ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-white text-slate-900'
                }`}
              >
                {camEnabled ? <Video className="w-6 h-6" /> : <VideoOff className="w-6 h-6" />}
              </button>
            )}

            <button
              type="button"
              onClick={handleHangup}
              aria-label="End call"
              className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
