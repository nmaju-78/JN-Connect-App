import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Camera,
  CameraOff,
  Check,
  Coins,
  Eye,
  Film,
  Gamepad2,
  Gift,
  Heart,
  LayoutGrid,
  Loader2,
  Lock,
  MessageCircle,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Plus,
  Radio,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Trophy,
  Users,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { auth } from '../firebase';
import { useLiveComments } from '../hooks/useSocialData';
import type { SendGiftResult } from '../hooks/useLiveGifts';
import {
  formatRelativeTime,
  getLiveEligibility,
  LIVE_LAYOUT_MODES,
  LIVE_TOPICS,
  VALIDATION,
} from '../lib/validation';
import type {
  CoinRechargePack,
  LiveBroadcastSource,
  LiveCoinRechargeRecord,
  LiveCoinWallet,
  LiveGiftItem,
  LiveGiftLeaderboard,
  LiveGiftPayoutRecord,
  LiveLayoutMode,
  LiveStream,
  LiveStreamGiftSummary,
  LiveTopic,
  MediaType,
  PublicProfile,
  SentLiveGiftEvent,
} from '../types';
import { Avatar } from './Avatar';
import {
  type ActiveGiftBanner,
  type ActiveGiftBurst,
  type CoinModalTab,
  CoinRechargeModal,
  LiveGiftDrawer,
  LiveGiftStageOverlay,
} from './LiveGiftOverlay';

interface LiveViewProps {
  currentUser: PublicProfile;
  profiles: PublicProfile[];
  liveStreams: LiveStream[];
  followingIds: Set<string>;
  onStartLive: (input: {
    title: string;
    topic: LiveTopic;
    layoutMode?: LiveLayoutMode;
    broadcastSource?: LiveBroadcastSource;
    gameTitle?: string;
  }) => Promise<string>;
  onUpdateLiveLayout?: (
    streamId: string,
    patch: {
      layoutMode: LiveLayoutMode;
      broadcastSource: LiveBroadcastSource;
      gameTitle?: string;
    }
  ) => Promise<void>;
  onEndLive: (streamId: string) => Promise<void>;
  onJoinViewer: (streamId: string) => Promise<void>;
  onLeaveViewer: (streamId: string) => Promise<void>;
  onLikeLive: (streamId: string) => Promise<void>;
  onSendLiveComment: (
    streamId: string,
    text: string,
    kind?: 'chat' | 'tip',
    tipAmount?: number
  ) => Promise<void>;
  onToggleFollow: (target: PublicProfile) => Promise<void>;
  onOpenSendMoney: (target: PublicProfile) => void;
  onOpenWallet?: () => void;
  onViewProfile: (target: PublicProfile) => void;
  onOpenCompose: (defaultType: MediaType) => void;
  liveGifts?: {
    gifts: LiveGiftItem[];
    packs: CoinRechargePack[];
    coinValueNgn: number;
    creatorSharePercent: number;
    paymentMode: 'live' | 'test' | 'unconfigured';
    wallet: LiveCoinWallet;
    recharges: LiveCoinRechargeRecord[];
    payouts?: LiveGiftPayoutRecord[];
    minBankPayoutNgn?: number;
    busy: boolean;
    recharging: boolean;
    converting?: boolean;
    withdrawing?: boolean;
    error: string | null;
    info: string | null;
    refreshBalance: () => Promise<void>;
    startCoinRecharge: (packId: string) => Promise<{ ok: boolean }>;
    verifyCoinRechargeRef: (reference: string) => Promise<boolean>;
    fetchStreamGiftSummary: (streamId: string) => Promise<LiveStreamGiftSummary | null>;
    sendLiveGift: (input: {
      streamId: string;
      hostUid: string;
      hostName: string;
      giftId: string;
      quantity?: number;
      sender: PublicProfile;
    }) => Promise<SendGiftResult>;
    fetchLeaderboard?: (range: 'week' | 'all') => Promise<LiveGiftLeaderboard | null>;
    convertEarningsToCoins?: (amountNgn: number) => Promise<boolean>;
    withdrawEarningsToBank?: (input: {
      amountNgn: number;
      bankCode: string;
      bankName: string;
      accountNumber: string;
      accountName: string;
    }) => Promise<boolean>;
    fetchPayoutBanks?: () => Promise<Array<{ name: string; code: string }>>;
    resolvePayoutBank?: (
      accountNumber: string,
      bankCode: string
    ) => Promise<{ ok: boolean; accountName?: string; error?: string }>;
  };
}

type PermissionStateStatus = 'prompt' | 'granted' | 'denied' | 'unsupported';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface FloatingBurst {
  id: string;
  emoji: string;
}

function captureVideoFrameJpeg(video: HTMLVideoElement | null): string | null {
  if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return null;
  }
  const maxWidth = 540;
  const scale = Math.min(1, maxWidth / video.videoWidth);
  const w = Math.max(160, Math.round(video.videoWidth * scale));
  const h = Math.max(90, Math.round(video.videoHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.56);
  return dataUrl.length <= 230_000 ? dataUrl : null;
}

export function LiveView({
  currentUser,
  profiles,
  liveStreams,
  followingIds,
  onStartLive,
  onUpdateLiveLayout,
  onEndLive,
  onJoinViewer,
  onLeaveViewer,
  onLikeLive,
  onSendLiveComment,
  onToggleFollow,
  onOpenSendMoney,
  onOpenWallet,
  onViewProfile,
  onOpenCompose,
  liveGifts,
}: LiveViewProps) {
  const minFollowers = VALIDATION.LIVE_MIN_FOLLOWERS;
  const minMonths = VALIDATION.LIVE_MIN_ACCOUNT_MONTHS;
  const minDays = VALIDATION.LIVE_MIN_ACCOUNT_DAYS;
  const eligibility = getLiveEligibility(
    currentUser.followersCount,
    currentUser.createdAt,
    auth.currentUser?.email,
    auth.currentUser?.emailVerified
  );
  const {
    isEligible,
    eligibleByFollowers,
    eligibleByAge,
    ownerBypass,
    followersCount,
    followersRemaining,
    followersPercent,
    accountAgeDays,
    daysRemaining,
    agePercent,
  } = eligibility;

  const [activeStreamId, setActiveStreamId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [topicDraft, setTopicDraft] = useState<LiveTopic>('General');
  const [layoutDraft, setLayoutDraft] = useState<LiveLayoutMode>('solo');
  const [gameTitleDraft, setGameTitleDraft] = useState('');
  const [startingLive, setStartingLive] = useState(false);
  const [endingLive, setEndingLive] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Device Permissions State (Camera, Mic, Video Game Screen)
  const [camPerm, setCamPerm] = useState<PermissionStateStatus>('prompt');
  const [micPerm, setMicPerm] = useState<PermissionStateStatus>('prompt');
  const [gamePerm, setGamePerm] = useState<PermissionStateStatus>(() =>
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function'
      ? 'prompt'
      : 'unsupported'
  );
  const [requestingPerm, setRequestingPerm] = useState<string | null>(null);

  // Real WebRTC + WebSocket Multi-Window Room State
  const [wsConnected, setWsConnected] = useState(false);
  const [roomViewerCount, setRoomViewerCount] = useState(0);
  const [hostOnline, setHostOnline] = useState(false);
  const [hostVideoEnabled, setHostVideoEnabled] = useState(true);
  const [hostAudioEnabled, setHostAudioEnabled] = useState(true);
  const [hostLayoutMode, setHostLayoutMode] = useState<LiveLayoutMode>('solo');
  const [hostBroadcastSource, setHostBroadcastSource] = useState<LiveBroadcastSource>('camera');
  const [hostGameTitle, setHostGameTitle] = useState('');
  const [localVideoEnabled, setLocalVideoEnabled] = useState(true);
  const [localAudioEnabled, setLocalAudioEnabled] = useState(true);
  const [localGameEnabled, setLocalGameEnabled] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [viewerMuted, setViewerMuted] = useState(false);
  const [remoteHasStream, setRemoteHasStream] = useState(false);
  const [remoteCamFrame, setRemoteCamFrame] = useState<string | null>(null);
  const [remoteGameFrame, setRemoteGameFrame] = useState<string | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [bursts, setBursts] = useState<FloatingBurst[]>([]);

  const hostVideoRef = useRef<HTMLVideoElement | null>(null);
  const hostGameVideoRef = useRef<HTMLVideoElement | null>(null);
  const viewerVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localGameStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const hostPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPeerRef = useRef<RTCPeerConnection | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const activeStream = useMemo(
    () => liveStreams.find((s) => s.id === activeStreamId) || null,
    [liveStreams, activeStreamId]
  );

  const isHostingActive = Boolean(
    activeStream && activeStream.hostUid === currentUser.uid && activeStream.status === 'live'
  );

  const activeLiveList = useMemo(
    () => liveStreams.filter((s) => s.status === 'live'),
    [liveStreams]
  );
  const recentEndedList = useMemo(
    () => liveStreams.filter((s) => s.status === 'ended').slice(0, 8),
    [liveStreams]
  );

  const profileMap = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    profiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [profiles]);

  const { comments: liveComments } = useLiveComments(activeStreamId);

  // Live Gifts & Recharge State
  const [giftDrawerOpen, setGiftDrawerOpen] = useState(false);
  const [rechargeOpen, setRechargeOpen] = useState(false);
  const [coinModalTab, setCoinModalTab] = useState<CoinModalTab>('recharge');
  const [streamGiftSummary, setStreamGiftSummary] = useState<LiveStreamGiftSummary | null>(null);
  const [giftBanners, setGiftBanners] = useState<ActiveGiftBanner[]>([]);
  const [giftBursts, setGiftBursts] = useState<ActiveGiftBurst[]>([]);
  const [giftNotice, setGiftNotice] = useState<string | null>(null);

  const spawnGiftAnimation = useCallback((event: SentLiveGiftEvent) => {
    const bannerId = `gb_${event.id}_${Math.random().toString(36).slice(2, 6)}`;
    setGiftBanners((prev) => [...prev.slice(-2), { id: bannerId, event }]);
    window.setTimeout(() => {
      setGiftBanners((prev) => prev.filter((item) => item.id !== bannerId));
    }, 3500);

    const count = event.giftTier === 'luxury' ? 10 : event.giftTier === 'premium' ? 7 : Math.min(6, Math.max(3, event.quantity + 2));
    const newBursts: ActiveGiftBurst[] = Array.from({ length: count }).map((_, idx) => ({
      id: `gr_${event.id}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      emoji: event.giftEmoji,
      leftPct: 12 + Math.round(Math.random() * 76),
      delayMs: idx * 95,
    }));
    setGiftBursts((prev) => [...prev.slice(-16), ...newBursts]);
    window.setTimeout(() => {
      const ids = new Set(newBursts.map((b) => b.id));
      setGiftBursts((prev) => prev.filter((item) => !ids.has(item.id)));
    }, 2900);
  }, []);

  useEffect(() => {
    if (!activeStreamId || !liveGifts) {
      setStreamGiftSummary(null);
      return;
    }
    let alive = true;
    void liveGifts.fetchStreamGiftSummary(activeStreamId).then((res) => {
      if (alive && res) setStreamGiftSummary(res);
    });
    return () => {
      alive = false;
    };
  }, [activeStreamId, liveGifts?.fetchStreamGiftSummary]);

  const handleSendGift = useCallback(
    async (gift: LiveGiftItem, quantity: number) => {
      if (!activeStream || !liveGifts) return;
      const result = await liveGifts.sendLiveGift({
        streamId: activeStream.id,
        hostUid: activeStream.hostUid,
        hostName: activeStream.hostName,
        giftId: gift.id,
        quantity,
        sender: currentUser,
      });
      if (!result.ok) {
        if (result.insufficientCoins) {
          setGiftDrawerOpen(false);
          setRechargeOpen(true);
        }
        throw new Error(result.error || 'Could not send gift.');
      }
      if (result.gift) {
        const g = result.gift;
        setGiftDrawerOpen(false);
        setGiftNotice(`Sent ${g.quantity > 1 ? `${g.quantity}× ` : ''}${g.giftEmoji} ${g.giftName} to ${activeStream.hostName}!`);
        window.setTimeout(() => setGiftNotice(null), 3500);
        // Log gift inside persistent Firestore live chat as kind: 'tip'
        void onSendLiveComment(
          activeStream.id,
          `Sent ${g.quantity > 1 ? `${g.quantity}× ` : ''}${g.giftEmoji} ${g.giftName} (${g.coinsTotal.toLocaleString()} coins)`,
          'tip',
          Math.min(1000000, Math.round(g.grossNgn))
        );
        void liveGifts.fetchStreamGiftSummary(activeStream.id).then((res) => {
          if (res) setStreamGiftSummary(res);
        });
      }
    },
    [activeStream, liveGifts, currentUser, onSendLiveComment]
  );

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [liveComments.length]);

  // Query initial browser camera/microphone permission status cleanly
  useEffect(() => {
    let mounted = true;
    const probe = async () => {
      if (typeof navigator === 'undefined') return;
      if (!navigator.mediaDevices?.getUserMedia) {
        if (mounted) {
          setCamPerm('unsupported');
          setMicPerm('unsupported');
        }
        return;
      }
      if (!navigator.permissions?.query) return;
      try {
        const cam = await navigator.permissions.query({ name: 'camera' as PermissionName });
        if (mounted) setCamPerm(cam.state as PermissionStateStatus);
        cam.onchange = () => mounted && setCamPerm(cam.state as PermissionStateStatus);
      } catch {
        // unsupported permission query
      }
      try {
        const mic = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (mounted) setMicPerm(mic.state as PermissionStateStatus);
        mic.onchange = () => mounted && setMicPerm(mic.state as PermissionStateStatus);
      } catch {
        // unsupported permission query
      }
    };
    void probe();
    return () => {
      mounted = false;
    };
  }, []);

  const spawnBurst = useCallback((emoji: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setBursts((prev) => [...prev.slice(-10), { id, emoji }]);
    window.setTimeout(() => {
      setBursts((prev) => prev.filter((item) => item.id !== id));
    }, 1600);
  }, []);

  const stopGameStream = useCallback(() => {
    if (localGameStreamRef.current) {
      localGameStreamRef.current.getTracks().forEach((t) => t.stop());
      localGameStreamRef.current = null;
    }
    if (hostGameVideoRef.current) {
      hostGameVideoRef.current.srcObject = null;
    }
    setLocalGameEnabled(false);
  }, []);

  const cleanupMediaAndRtc = useCallback(() => {
    hostPeersRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {
        // ignore
      }
    });
    hostPeersRef.current.clear();

    if (viewerPeerRef.current) {
      try {
        viewerPeerRef.current.close();
      } catch {
        // ignore
      }
      viewerPeerRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    stopGameStream();

    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => track.stop());
      remoteStreamRef.current = null;
    }

    if (hostVideoRef.current) {
      hostVideoRef.current.srcObject = null;
    }
    if (viewerVideoRef.current) {
      viewerVideoRef.current.srcObject = null;
    }

    setWsConnected(false);
    setRemoteHasStream(false);
    setRemoteCamFrame(null);
    setRemoteGameFrame(null);
    setHostOnline(false);
    setRoomViewerCount(0);
  }, [stopGameStream]);

  useEffect(() => {
    return () => {
      cleanupMediaAndRtc();
    };
  }, [cleanupMediaAndRtc]);

  const computeBroadcastSource = useCallback(
    (camOn: boolean, gameOn: boolean): LiveBroadcastSource => {
      if (gameOn && camOn) return 'camera_plus_game';
      if (gameOn) return 'game_screen';
      return 'camera';
    },
    []
  );

  // Interactive permission requests for Camera, Mic, and Video Game Screen Broadcast
  const requestCameraAndMicPermission = useCallback(async (mode: 'camera' | 'mic' | 'both') => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStudioError('Camera & microphone capture is unavailable in this browser.');
      return false;
    }
    setRequestingPerm(mode);
    setStudioError(null);
    try {
      const constraints: MediaStreamConstraints =
        mode === 'camera'
          ? { video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } }
          : mode === 'mic'
          ? { audio: true }
          : {
              video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
              audio: true,
            };
      const testStream = await navigator.mediaDevices.getUserMedia(constraints);
      if (mode !== 'mic') setCamPerm('granted');
      if (mode !== 'camera') setMicPerm('granted');
      testStream.getTracks().forEach((t) => t.stop());
      return true;
    } catch {
      if (mode !== 'mic') setCamPerm('denied');
      if (mode !== 'camera') setMicPerm('denied');
      setStudioError(
        `Permission was denied for ${
          mode === 'camera' ? 'camera' : mode === 'mic' ? 'microphone' : 'camera & microphone'
        }. Enable it in your browser site permissions.`
      );
      return false;
    } finally {
      setRequestingPerm(null);
    }
  }, []);

  const syncLayoutToRoom = useCallback(
    (nextLayout: LiveLayoutMode, camOn: boolean, gameOn: boolean, gameTitle: string) => {
      const nextSource = computeBroadcastSource(camOn, gameOn);
      setHostLayoutMode(nextLayout);
      setHostBroadcastSource(nextSource);
      setHostGameTitle(gameTitle);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'host-layout',
            layoutMode: nextLayout,
            broadcastSource: nextSource,
            gameTitle,
          })
        );
      }
      if (activeStreamId && isHostingActive && onUpdateLiveLayout) {
        void onUpdateLiveLayout(activeStreamId, {
          layoutMode: nextLayout,
          broadcastSource: nextSource,
          gameTitle,
        });
      }
    },
    [activeStreamId, computeBroadcastSource, isHostingActive, onUpdateLiveLayout]
  );

  const renegotiateHostPeers = useCallback(async () => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    for (const [viewerId, pc] of hostPeersRef.current.entries()) {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        ws.send(JSON.stringify({ type: 'offer', targetId: viewerId, sdp: pc.localDescription }));
      } catch {
        // ignore closed peer
      }
    }
  }, []);

  const requestGameScreenCapture = useCallback(
    async (activateLiveStage = false) => {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setGamePerm('unsupported');
        setStudioError('Screen / video game capture requires Chrome/Edge/Desktop or the JN CONNECT Android APK.');
        return false;
      }
      setRequestingPerm('game');
      setStudioError(null);
      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 30 } },
          audio: true,
        });
        stopGameStream();
        localGameStreamRef.current = displayStream;
        setGamePerm('granted');
        setLocalGameEnabled(true);

        if (layoutDraft === 'solo' && !activateLiveStage) {
          setLayoutDraft('game_pip');
        }

        const videoTrack = displayStream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            stopGameStream();
            if (isHostingActive) {
              syncLayoutToRoom(hostLayoutMode, localVideoEnabled, false, hostGameTitle);
            }
          };
        }

        if (activateLiveStage && hostGameVideoRef.current) {
          hostGameVideoRef.current.srcObject = displayStream;
          const nextLayout = hostLayoutMode === 'solo' ? 'game_pip' : hostLayoutMode;
          hostPeersRef.current.forEach((pc) => {
            if (videoTrack) {
              pc.addTrack(videoTrack, displayStream);
            }
          });
          await renegotiateHostPeers();
          syncLayoutToRoom(nextLayout, localVideoEnabled, true, hostGameTitle || gameTitleDraft);
        }
        return true;
      } catch {
        setGamePerm((prev) => (prev === 'granted' ? 'granted' : 'prompt'));
        setMediaNotice('Video game screen share was cancelled or blocked.');
        return false;
      } finally {
        setRequestingPerm(null);
      }
    },
    [
      gameTitleDraft,
      hostGameTitle,
      hostLayoutMode,
      isHostingActive,
      layoutDraft,
      localVideoEnabled,
      renegotiateHostPeers,
      stopGameStream,
      syncLayoutToRoom,
    ]
  );

  // Acquire local camera/mic when hosting
  const acquireHostStream = useCallback(async (mode: 'user' | 'environment') => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaNotice('Camera/microphone streaming is unavailable in this browser.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      localStreamRef.current = stream;
      if (hostVideoRef.current) {
        hostVideoRef.current.srcObject = stream;
      }
      setCamPerm('granted');
      setMicPerm('granted');
      setMediaNotice(null);
      setLocalVideoEnabled(true);
      setLocalAudioEnabled(true);
      return stream;
    } catch {
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        localStreamRef.current = audioOnly;
        setMicPerm('granted');
        setLocalVideoEnabled(false);
        setLocalAudioEnabled(true);
        setMediaNotice('Camera access was blocked; broadcasting live audio + room chat.');
        return audioOnly;
      } catch {
        setMediaNotice('Allow camera/microphone permissions to stream video, or run live chat room.');
        return null;
      }
    }
  }, []);

  // Connect WebSocket signaling & WebRTC peer lifecycle for the active room
  useEffect(() => {
    if (!activeStreamId || !activeStream || activeStream.status !== 'live') {
      cleanupMediaAndRtc();
      return;
    }

    let cancelled = false;
    const role: 'host' | 'viewer' = activeStream.hostUid === currentUser.uid ? 'host' : 'viewer';
    const initialLayout: LiveLayoutMode = activeStream.layoutMode || layoutDraft || 'solo';
    const initialSource: LiveBroadcastSource =
      activeStream.broadcastSource || computeBroadcastSource(localVideoEnabled, localGameEnabled);
    const initialGameTitle = activeStream.gameTitle || gameTitleDraft || '';

    setHostLayoutMode(initialLayout);
    setHostBroadcastSource(initialSource);
    setHostGameTitle(initialGameTitle);

    if (role === 'viewer') {
      void onJoinViewer(activeStreamId);
    }

    const connectRoom = async () => {
      const currentUserAuth = auth.currentUser;
      if (!currentUserAuth) return;
      const idToken = await currentUserAuth.getIdToken();
      if (cancelled) return;

      if (role === 'host' && !localStreamRef.current) {
        await acquireHostStream(facingMode);
        if (cancelled) return;
      }

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/live`);
      wsRef.current = ws;

      const createHostPeerForViewer = async (viewerId: string) => {
        const existingPc = hostPeersRef.current.get(viewerId);
        if (existingPc) {
          existingPc.close();
          hostPeersRef.current.delete(viewerId);
        }
        const pc = new RTCPeerConnection(RTC_CONFIG);
        hostPeersRef.current.set(viewerId, pc);

        const stream = localStreamRef.current;
        if (stream) {
          stream.getTracks().forEach((track) => {
            pc.addTrack(track, stream);
          });
        }
        const gameStream = localGameStreamRef.current;
        if (gameStream) {
          gameStream.getVideoTracks().forEach((track) => {
            pc.addTrack(track, gameStream);
          });
        }

        pc.onicecandidate = (ev) => {
          if (ev.candidate && ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ice-candidate',
                targetId: viewerId,
                candidate: ev.candidate,
              })
            );
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
            hostPeersRef.current.delete(viewerId);
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'offer',
              targetId: viewerId,
              sdp: pc.localDescription,
            })
          );
        }
      };

      const ensureViewerPeer = () => {
        if (viewerPeerRef.current) return viewerPeerRef.current;
        const pc = new RTCPeerConnection(RTC_CONFIG);
        viewerPeerRef.current = pc;

        pc.ontrack = (ev) => {
          const [firstStream] = ev.streams;
          const mediaStream = firstStream || remoteStreamRef.current || new MediaStream();
          if (!firstStream) {
            mediaStream.addTrack(ev.track);
          }
          remoteStreamRef.current = mediaStream;
          if (viewerVideoRef.current) {
            viewerVideoRef.current.srcObject = mediaStream;
          }
          setRemoteHasStream(true);
        };

        pc.onicecandidate = (ev) => {
          if (ev.candidate && ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ice-candidate',
                candidate: ev.candidate,
              })
            );
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
            setRemoteHasStream(false);
          }
        };

        return pc;
      };

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'join',
            streamId: activeStreamId,
            role,
            idToken,
            displayName: currentUser.displayName,
            videoEnabled: localVideoEnabled,
            audioEnabled: localAudioEnabled,
            layoutMode: initialLayout,
            broadcastSource: initialSource,
            gameTitle: initialGameTitle,
          })
        );
      };

      ws.onmessage = async (event) => {
        if (cancelled) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const msgType = typeof msg.type === 'string' ? msg.type : '';
        if (msgType === 'error') {
          setStudioError(typeof msg.message === 'string' ? msg.message : 'Live connection error.');
        } else if (msgType === 'joined') {
          if (role === 'viewer') {
            setHostOnline(Boolean(msg.hostOnline));
            const vidOn = msg.videoEnabled !== false;
            setHostVideoEnabled(vidOn);
            if (!vidOn) setRemoteCamFrame(null);
            setHostAudioEnabled(msg.audioEnabled !== false);
            if (typeof msg.layoutMode === 'string') setHostLayoutMode(msg.layoutMode as LiveLayoutMode);
            if (typeof msg.broadcastSource === 'string') {
              setHostBroadcastSource(msg.broadcastSource as LiveBroadcastSource);
            }
            if (typeof msg.gameTitle === 'string') setHostGameTitle(msg.gameTitle);
          } else {
            setHostOnline(true);
          }
        } else if (msgType === 'room-state') {
          setRoomViewerCount(Number(msg.viewerCount) || 0);
          setHostOnline(Boolean(msg.hostOnline));
          if (typeof msg.videoEnabled === 'boolean') {
            setHostVideoEnabled(msg.videoEnabled);
            if (!msg.videoEnabled) setRemoteCamFrame(null);
          }
          if (typeof msg.audioEnabled === 'boolean') setHostAudioEnabled(msg.audioEnabled);
          if (typeof msg.layoutMode === 'string') setHostLayoutMode(msg.layoutMode as LiveLayoutMode);
          if (typeof msg.broadcastSource === 'string') {
            setHostBroadcastSource(msg.broadcastSource as LiveBroadcastSource);
          }
          if (typeof msg.gameTitle === 'string') setHostGameTitle(msg.gameTitle);
        } else if (msgType === 'host-online') {
          setHostOnline(true);
          const vidOn = msg.videoEnabled !== false;
          setHostVideoEnabled(vidOn);
          if (!vidOn) setRemoteCamFrame(null);
          setHostAudioEnabled(msg.audioEnabled !== false);
          if (typeof msg.layoutMode === 'string') setHostLayoutMode(msg.layoutMode as LiveLayoutMode);
          if (typeof msg.broadcastSource === 'string') {
            setHostBroadcastSource(msg.broadcastSource as LiveBroadcastSource);
          }
          if (typeof msg.gameTitle === 'string') setHostGameTitle(msg.gameTitle);
        } else if (msgType === 'host-offline') {
          setHostOnline(false);
          setRemoteHasStream(false);
          setRemoteCamFrame(null);
          setRemoteGameFrame(null);
        } else if (msgType === 'host-media-state') {
          const vidOn = msg.videoEnabled !== false;
          setHostVideoEnabled(vidOn);
          if (!vidOn) setRemoteCamFrame(null);
          setHostAudioEnabled(msg.audioEnabled !== false);
        } else if (msgType === 'host-layout') {
          if (typeof msg.layoutMode === 'string') setHostLayoutMode(msg.layoutMode as LiveLayoutMode);
          if (typeof msg.broadcastSource === 'string') {
            setHostBroadcastSource(msg.broadcastSource as LiveBroadcastSource);
          }
          if (typeof msg.gameTitle === 'string') setHostGameTitle(msg.gameTitle);
        } else if (msgType === 'live-frame' && role === 'viewer') {
          const data = typeof msg.data === 'string' ? msg.data : '';
          const slot = msg.slot === 'game' ? 'game' : 'cam';
          if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(data)) {
            setHostOnline(true);
            if (slot === 'game') {
              setRemoteGameFrame(data);
            } else {
              setRemoteCamFrame(data);
            }
          }
        } else if (msgType === 'host-ended') {
          setHostOnline(false);
          setRemoteHasStream(false);
          setRemoteCamFrame(null);
          setRemoteGameFrame(null);
          setMediaNotice('The creator ended this live broadcast.');
        } else if (msgType === 'viewer-joined' && role === 'host') {
          const viewerId = typeof msg.viewerId === 'string' ? msg.viewerId : '';
          if (viewerId) {
            await createHostPeerForViewer(viewerId).catch(() => undefined);
          }
        } else if (msgType === 'viewer-left' && role === 'host') {
          const viewerId = typeof msg.viewerId === 'string' ? msg.viewerId : '';
          const pc = hostPeersRef.current.get(viewerId);
          if (pc) {
            pc.close();
            hostPeersRef.current.delete(viewerId);
          }
        } else if (msgType === 'offer' && role === 'viewer') {
          const pc = ensureViewerPeer();
          const sdp = msg.sdp as RTCSessionDescriptionInit;
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'answer', sdp: pc.localDescription }));
          }
        } else if (msgType === 'answer' && role === 'host') {
          const fromId = typeof msg.fromId === 'string' ? msg.fromId : '';
          const pc = hostPeersRef.current.get(fromId);
          if (pc && msg.sdp) {
            await pc
              .setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit))
              .catch(() => undefined);
          }
        } else if (msgType === 'ice-candidate' && msg.candidate) {
          const candidate = new RTCIceCandidate(msg.candidate as RTCIceCandidateInit);
          if (role === 'host') {
            const fromId = typeof msg.fromId === 'string' ? msg.fromId : '';
            const pc = hostPeersRef.current.get(fromId);
            if (pc) await pc.addIceCandidate(candidate).catch(() => undefined);
          } else if (viewerPeerRef.current) {
            await viewerPeerRef.current.addIceCandidate(candidate).catch(() => undefined);
          }
        } else if (msgType === 'reaction') {
          spawnBurst(typeof msg.emoji === 'string' ? msg.emoji : '❤️');
        } else if (msgType === 'gift' && msg.gift && typeof msg.gift === 'object') {
          const giftEvent = msg.gift as SentLiveGiftEvent;
          if (giftEvent.giftEmoji && giftEvent.senderName) {
            spawnGiftAnimation(giftEvent);
            if (activeStreamId && liveGifts) {
              void liveGifts.fetchStreamGiftSummary(activeStreamId).then((res) => {
                if (res) setStreamGiftSummary(res);
              });
              if (role === 'host') {
                void liveGifts.refreshBalance();
              }
            }
          }
        }
      };

      ws.onclose = () => {
        if (!cancelled) setWsConnected(false);
      };
    };

    void connectRoom();

    return () => {
      cancelled = true;
      if (role === 'viewer') {
        void onLeaveViewer(activeStreamId);
      }
      cleanupMediaAndRtc();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStreamId, activeStream?.status, activeStream?.hostUid]);

  // Periodically relay host JPEG snapshots for Android APK <-> Web multi-window compatibility
  useEffect(() => {
    if (!isHostingActive || !wsConnected) return;
    const timer = window.setInterval(() => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (roomViewerCount <= 0) return;

      if (localVideoEnabled && hostVideoRef.current) {
        const camFrame = captureVideoFrameJpeg(hostVideoRef.current);
        if (camFrame) {
          ws.send(JSON.stringify({ type: 'live-frame', slot: 'cam', data: camFrame }));
        }
      }
      if (localGameEnabled && hostGameVideoRef.current) {
        const gameFrame = captureVideoFrameJpeg(hostGameVideoRef.current);
        if (gameFrame) {
          ws.send(JSON.stringify({ type: 'live-frame', slot: 'game', data: gameFrame }));
        }
      }
    }, 240);
    return () => window.clearInterval(timer);
  }, [isHostingActive, wsConnected, roomViewerCount, localVideoEnabled, localGameEnabled]);

  // Keep video refs synced if stream already captured
  useEffect(() => {
    if (isHostingActive && hostVideoRef.current && localStreamRef.current) {
      if (hostVideoRef.current.srcObject !== localStreamRef.current) {
        hostVideoRef.current.srcObject = localStreamRef.current;
      }
    }
    if (isHostingActive && hostGameVideoRef.current && localGameStreamRef.current) {
      if (hostGameVideoRef.current.srcObject !== localGameStreamRef.current) {
        hostGameVideoRef.current.srcObject = localGameStreamRef.current;
      }
    }
  }, [isHostingActive, activeStreamId, hostLayoutMode, localGameEnabled]);

  useEffect(() => {
    if (!isHostingActive && viewerVideoRef.current && remoteStreamRef.current) {
      if (viewerVideoRef.current.srcObject !== remoteStreamRef.current) {
        viewerVideoRef.current.srcObject = remoteStreamRef.current;
      }
    }
  }, [isHostingActive, remoteHasStream, hostLayoutMode]);

  const handleStartLive = async (e: React.FormEvent) => {
    e.preventDefault();
    setStudioError(null);
    if (!isEligible) {
      setStudioError(
        `Going Live unlocks at ${minFollowers.toLocaleString()} followers/friends or ${minMonths} months (${minDays} days) account age.`
      );
      return;
    }
    const cleanTitle = titleDraft.trim();
    if (cleanTitle.length < VALIDATION.LIVE_TITLE_MIN) {
      setStudioError(`Enter a live broadcast title (at least ${VALIDATION.LIVE_TITLE_MIN} characters).`);
      return;
    }

    setStartingLive(true);
    try {
      await acquireHostStream(facingMode);
      const source = computeBroadcastSource(true, Boolean(localGameStreamRef.current));
      const newStreamId = await onStartLive({
        title: cleanTitle,
        topic: topicDraft,
        layoutMode: layoutDraft,
        broadcastSource: source,
        gameTitle: gameTitleDraft.trim(),
      });
      setTitleDraft('');
      setActiveStreamId(newStreamId);
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : 'Unable to start live broadcast.');
    } finally {
      setStartingLive(false);
    }
  };

  const handleEndBroadcast = async () => {
    if (!activeStream || endingLive) return;
    setEndingLive(true);
    try {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'host-ended' }));
      }
      await onEndLive(activeStream.id);
      cleanupMediaAndRtc();
      setActiveStreamId(null);
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : 'Unable to end broadcast.');
    } finally {
      setEndingLive(false);
    }
  };

  const handleExitRoom = () => {
    if (isHostingActive) {
      void handleEndBroadcast();
      return;
    }
    cleanupMediaAndRtc();
    setActiveStreamId(null);
  };

  const toggleHostMic = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextAudio = !localAudioEnabled;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = nextAudio;
    });
    setLocalAudioEnabled(nextAudio);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'host-media-state',
          videoEnabled: localVideoEnabled,
          audioEnabled: nextAudio,
        })
      );
    }
  };

  const toggleHostCamera = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextVideo = !localVideoEnabled;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = nextVideo;
    });
    setLocalVideoEnabled(nextVideo);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'host-media-state',
          videoEnabled: nextVideo,
          audioEnabled: localAudioEnabled,
        })
      );
    }
  };

  const flipHostCamera = async () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    const stream = await acquireHostStream(nextMode);
    if (!stream) return;
    const newVideoTrack = stream.getVideoTracks()[0];
    const newAudioTrack = stream.getAudioTracks()[0];
    hostPeersRef.current.forEach((pc) => {
      pc.getSenders().forEach((sender) => {
        if (sender.track?.kind === 'video' && newVideoTrack) {
          void sender.replaceTrack(newVideoTrack);
        }
        if (sender.track?.kind === 'audio' && newAudioTrack) {
          void sender.replaceTrack(newAudioTrack);
        }
      });
    });
  };

  const handleToggleHostGameScreen = async () => {
    if (localGameEnabled) {
      stopGameStream();
      syncLayoutToRoom(hostLayoutMode, localVideoEnabled, false, hostGameTitle);
    } else {
      await requestGameScreenCapture(true);
    }
  };

  const handleSendReaction = async (emoji: string) => {
    if (!activeStream || activeStream.status !== 'live') return;
    spawnBurst(emoji);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'reaction',
          emoji,
          senderName: currentUser.displayName,
        })
      );
    }
    await onLikeLive(activeStream.id);
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStream || activeStream.status !== 'live' || sendingChat) return;
    const clean = chatInput.trim();
    if (!clean) return;
    setSendingChat(true);
    try {
      await onSendLiveComment(activeStream.id, clean, 'chat', 0);
      setChatInput('');
    } finally {
      setSendingChat(false);
    }
  };

  const handleShareProfile = async () => {
    const shareText = `Follow @${currentUser.handle} on JN CONNECT (${window.location.origin})`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${currentUser.displayName} on JN CONNECT`,
          text: shareText,
          url: window.location.origin,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setShareFeedback('Profile invite link copied! Share it to grow your followers.');
      window.setTimeout(() => setShareFeedback(null), 3500);
    } catch {
      setShareFeedback(shareText);
    }
  };

  // --- ACTIVE MULTI-WINDOW LIVE ROOM VIEW (HOST OR VIEWER) ---
  if (activeStream) {
    const isHost = activeStream.hostUid === currentUser.uid;
    const hostProfile = profileMap.get(activeStream.hostUid);
    const isFollowingHost = followingIds.has(activeStream.hostUid);
    const liveViewerTotal = Math.max(activeStream.viewerCount || 0, roomViewerCount);
    const effectiveLayout: LiveLayoutMode = activeStream.layoutMode || hostLayoutMode || 'solo';
    const effectiveGameTitle = activeStream.gameTitle || hostGameTitle;
    const hasAnyHostVisual = isHost
      ? localVideoEnabled || localGameEnabled
      : (remoteHasStream && hostVideoEnabled) || Boolean(remoteCamFrame) || Boolean(remoteGameFrame);

    const renderCameraPane = (compact = false) => (
      <div className="relative w-full h-full bg-zinc-900 overflow-hidden flex items-center justify-center">
        {isHost ? (
          <video
            ref={hostVideoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${
              facingMode === 'user' ? '-scale-x-100' : ''
            } ${localVideoEnabled ? 'opacity-100' : 'opacity-20'}`}
          />
        ) : remoteHasStream ? (
          <video
            ref={viewerVideoRef}
            autoPlay
            playsInline
            muted={viewerMuted}
            className={`w-full h-full object-contain ${hostVideoEnabled ? 'opacity-100' : 'opacity-20'}`}
          />
        ) : remoteCamFrame ? (
          <img
            src={remoteCamFrame}
            alt="Creator camera live feed"
            className="w-full h-full object-cover"
          />
        ) : null}
        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/65 text-white text-[10px] font-semibold backdrop-blur-xs">
          {compact ? 'Cam' : `Camera · ${activeStream.hostName}`}
        </span>
      </div>
    );

    const renderGamePane = (compact = false) => (
      <div className="relative w-full h-full bg-slate-950 overflow-hidden flex items-center justify-center">
        {isHost && localGameEnabled ? (
          <video
            ref={hostGameVideoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-contain bg-black"
          />
        ) : !isHost && remoteGameFrame ? (
          <img
            src={remoteGameFrame}
            alt="Video game live broadcast"
            className="w-full h-full object-contain bg-black"
          />
        ) : (
          <div className="flex flex-col items-center justify-center px-4 text-center">
            <Gamepad2 className="w-8 h-8 text-emerald-400/80 mb-2" />
            <p className="text-xs font-bold text-white">
              {effectiveGameTitle || 'Game / Screen Window'}
            </p>
            <p className="text-[11px] text-zinc-400 mt-1 max-w-[200px]">
              {isHost
                ? 'Tap Share Game below to broadcast your game screen into this window.'
                : 'Waiting for creator to share game screen feed...'}
            </p>
          </div>
        )}
        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-emerald-600/85 text-white text-[10px] font-bold inline-flex items-center gap-1">
          <Gamepad2 className="w-3 h-3" />
          <span>{compact ? 'Game' : effectiveGameTitle || 'Game Broadcast'}</span>
        </span>
      </div>
    );

    return (
      <div className="space-y-3.5 pb-24 lg:pb-10">
        {/* Room Header */}
        <div className="bg-white rounded-2xl border border-slate-200/85 p-3.5 flex items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleExitRoom}
              aria-label="Leave live room"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <Avatar src={activeStream.hostAvatar} name={activeStream.hostName} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                  {activeStream.title}
                </h1>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
                <span className="font-semibold text-slate-700 truncate">{activeStream.hostName}</span>
                <span aria-hidden="true">·</span>
                <span>{activeStream.topic}</span>
                {effectiveGameTitle && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 font-semibold truncate">{effectiveGameTitle}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {liveGifts && (
              <button
                type="button"
                onClick={() => setRechargeOpen(true)}
                className="min-h-[34px] px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-mono-num font-bold inline-flex items-center gap-1 cursor-pointer"
                title="Recharge Live Coins"
              >
                <Coins className="w-3.5 h-3.5 text-amber-600" />
                <span>{liveGifts.wallet.coins.toLocaleString()}</span>
                <Plus className="w-3 h-3 text-amber-700" />
              </button>
            )}
            {activeStream.status === 'live' ? (
              <span className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold tracking-wide inline-flex items-center gap-1">
                <Radio className="w-3 h-3" />
                <span>LIVE</span>
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-700 text-[11px] font-bold">
                ENDED
              </span>
            )}
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-mono-num font-semibold inline-flex items-center gap-1">
              <Eye className="w-3.5 h-3.5 text-slate-500" />
              <span>{liveViewerTotal}</span>
            </span>
          </div>
        </div>

        {/* Gift & Recharge Notice */}
        {(giftNotice || liveGifts?.info) && (
          <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
            {giftNotice || liveGifts?.info}
          </div>
        )}

        {/* Host Live Multi-Window Switcher */}
        {isHost && activeStream.status === 'live' && (
          <div className="bg-white rounded-2xl border border-slate-200/85 p-3 flex items-center justify-between gap-2 flex-wrap shadow-2xs">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <LayoutGrid className="w-4 h-4 text-emerald-600" />
              <span>Multi-Window Layout:</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LIVE_LAYOUT_MODES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    syncLayoutToRoom(opt.id, localVideoEnabled, localGameEnabled, hostGameTitle)
                  }
                  className={`min-h-[34px] px-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    effectiveLayout === opt.id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Multi-Window Live Video Stage */}
        <div className="relative rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-800 aspect-[9/14] sm:aspect-video max-h-[540px]">
          {effectiveLayout === 'solo' && (
            <div className="w-full h-full">
              {isHost && localGameEnabled && !localVideoEnabled ? renderGamePane() : renderCameraPane()}
            </div>
          )}

          {effectiveLayout === 'split' && (
            <div className="w-full h-full grid grid-cols-1 sm:grid-cols-2 gap-1 bg-zinc-950 p-1">
              <div className="rounded-xl overflow-hidden">{renderCameraPane(true)}</div>
              <div className="rounded-xl overflow-hidden">{renderGamePane(true)}</div>
            </div>
          )}

          {effectiveLayout === 'game_pip' && (
            <div className="relative w-full h-full">
              {renderGamePane()}
              <div className="absolute top-3 right-3 w-32 sm:w-44 aspect-[3/4] sm:aspect-video rounded-xl overflow-hidden border-2 border-white/80 shadow-xl z-10 bg-zinc-900">
                {renderCameraPane(true)}
              </div>
            </div>
          )}

          {effectiveLayout === 'multi_grid' && (
            <div className="w-full h-full grid grid-cols-2 grid-rows-2 gap-1 bg-zinc-950 p-1">
              <div className="rounded-xl overflow-hidden">{renderCameraPane(true)}</div>
              <div className="rounded-xl overflow-hidden">{renderGamePane(true)}</div>
              <div className="rounded-xl overflow-hidden bg-slate-900 border border-slate-800 p-3 flex flex-col justify-center">
                <div className="flex items-center gap-2">
                  <Avatar src={activeStream.hostAvatar} name={activeStream.hostName} size="sm" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{activeStream.hostName}</p>
                    <p className="text-[10px] text-emerald-400 font-semibold truncate">
                      {activeStream.topic}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-300 mt-2 line-clamp-2">{activeStream.title}</p>
              </div>
              <div className="rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800 p-3 flex flex-col justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                  Live Engagement
                </span>
                <div>
                  <p className="text-lg font-extrabold text-white font-mono-num">
                    {liveViewerTotal} watching
                  </p>
                  <p className="text-[11px] text-zinc-400 font-mono-num">
                    {activeStream.likesCount.toLocaleString()} reactions · {liveComments.length} chat
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Overlay when camera off / connecting / ended in solo */}
          {effectiveLayout === 'solo' && (!hasAnyHostVisual || activeStream.status === 'ended') && (
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center bg-zinc-950/75 pointer-events-none">
              <Avatar src={activeStream.hostAvatar} name={activeStream.hostName} size="lg" />
              <p className="text-sm font-bold text-white mt-3">{activeStream.hostName}</p>
              <p className="text-xs text-zinc-300 mt-1 max-w-xs leading-relaxed">
                {activeStream.status === 'ended'
                  ? 'This live broadcast has ended.'
                  : isHost
                  ? mediaNotice || 'Camera is turned off. Viewers can still hear your mic and chat live.'
                  : !hostOnline
                  ? 'Waiting for creator stream connection...'
                  : !hostVideoEnabled
                  ? 'Creator paused camera video (audio & live chat remain active).'
                  : !wsConnected
                  ? 'Connecting to live room...'
                  : 'Connecting live video stream...'}
              </p>
            </div>
          )}

          {/* Server-Verified Live Gift Banners & Emoji Bursts */}
          <LiveGiftStageOverlay banners={giftBanners} bursts={giftBursts} />

          {/* Floating Reactions */}
          <div className="pointer-events-none absolute right-4 bottom-20 flex flex-col items-center gap-1 z-20">
            {bursts.map((b) => (
              <span key={b.id} className="text-2xl animate-bounce drop-shadow">
                {b.emoji}
              </span>
            ))}
          </div>

          {/* Bottom Scrim Controls */}
          <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/90 via-black/55 to-transparent flex items-center justify-between gap-2 z-20">
            {isHost ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={toggleHostMic}
                  className={`min-h-[38px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    localAudioEnabled ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-rose-600 text-white'
                  }`}
                >
                  {localAudioEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                  <span>{localAudioEnabled ? 'Mic' : 'Muted'}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleHostCamera}
                  className={`min-h-[38px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    localVideoEnabled ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-rose-600 text-white'
                  }`}
                >
                  {localVideoEnabled ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
                  <span>{localVideoEnabled ? 'Cam' : 'Cam Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void flipHostCamera()}
                  className="min-h-[38px] px-2.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Flip</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleHostGameScreen()}
                  className={`min-h-[38px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    localGameEnabled
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'bg-white/20 text-white hover:bg-white/30'
                  }`}
                >
                  {localGameEnabled ? <MonitorOff className="w-3.5 h-3.5" /> : <Gamepad2 className="w-3.5 h-3.5" />}
                  <span>{localGameEnabled ? 'Stop Game' : 'Share Game'}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setViewerMuted((prev) => !prev)}
                  className="min-h-[38px] px-3 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {viewerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  <span>{viewerMuted ? 'Unmute' : 'Sound On'}</span>
                </button>
                {hostProfile && (
                  <>
                    <button
                      type="button"
                      onClick={() => void onToggleFollow(hostProfile)}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                        isFollowingHost
                          ? 'bg-white/20 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      }`}
                    >
                      {isFollowingHost ? 'Following' : 'Follow'}
                    </button>
                    <button
                      type="button"
                      onClick={() => (liveGifts ? setGiftDrawerOpen(true) : onOpenSendMoney(hostProfile))}
                      className="min-h-[38px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <Gift className="w-3.5 h-3.5" />
                      <span>Send Gift</span>
                    </button>
                  </>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 shrink-0">
              {!isHost && activeStream.status === 'live' && (
                <button
                  type="button"
                  onClick={() => void handleSendReaction('❤️')}
                  className="min-h-[38px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Heart className="w-4 h-4 fill-current" />
                  <span className="font-mono-num">{activeStream.likesCount}</span>
                </button>
              )}
              {isHost && activeStream.status === 'live' && (
                <button
                  type="button"
                  onClick={() => void handleEndBroadcast()}
                  disabled={endingLive}
                  className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {endingLive && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>End Live</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Stream Gift Summary & Top Supporters Strip */}
        {liveGifts && (isHost || (streamGiftSummary && streamGiftSummary.totalCoins > 0)) && (
          <div className="bg-white rounded-2xl border border-slate-200/85 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <Trophy className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 font-mono-num">
                  {(streamGiftSummary?.totalCoins || 0).toLocaleString()} coins gifted
                  {isHost && liveGifts.wallet.earnedNgn > 0 && (
                    <span className="text-emerald-700 ml-1.5">
                      · Earned ₦{liveGifts.wallet.earnedNgn.toLocaleString('en-NG')}
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {streamGiftSummary && streamGiftSummary.topGifters.length > 0
                    ? `Top supporter: ${streamGiftSummary.topGifters[0].name} (${streamGiftSummary.topGifters[0].coins.toLocaleString()}c)`
                    : `Viewers can send gifts right inside this live room (${liveGifts.creatorSharePercent}% goes to you)`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!isHost && (
                <button
                  type="button"
                  onClick={() => setGiftDrawerOpen(true)}
                  className="min-h-[34px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span>Gift</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setRechargeOpen(true)}
                className="min-h-[34px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Coins className="w-3.5 h-3.5 text-amber-600" />
                <span>Recharge</span>
              </button>
            </div>
          </div>
        )}

        {/* Real-Time Live Room Chat */}
        <div className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden shadow-2xs">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              <h2 className="font-display text-sm font-bold text-slate-900">Live Chat</h2>
            </div>
            <span className="text-xs text-slate-500 font-mono-num">
              {activeStream.likesCount.toLocaleString()} reactions
            </span>
          </div>

          <div className="max-h-64 overflow-y-auto px-4 py-3 space-y-2.5 bg-slate-50/50">
            {liveComments.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                No comments yet. Say hello in the live room!
              </p>
            ) : (
              liveComments.map((c) => {
                const isGift = c.kind === 'tip';
                return (
                  <div
                    key={c.id}
                    className={`flex items-start gap-2.5 ${
                      isGift
                        ? 'p-2 rounded-xl bg-amber-50 border border-amber-200/90'
                        : ''
                    }`}
                  >
                    <Avatar src={c.authorAvatar} name={c.authorName} size="xs" />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs leading-relaxed break-words ${
                          isGift ? 'text-amber-950 font-semibold' : 'text-slate-800'
                        }`}
                      >
                        <span className="font-bold text-slate-900 mr-1.5">{c.authorName}</span>
                        {isGift && <Gift className="w-3 h-3 text-amber-600 inline mr-1 -mt-0.5" />}
                        {c.text}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {activeStream.status === 'live' ? (
            <form
              onSubmit={handleSendChat}
              className="p-3 border-t border-slate-100 flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value.slice(0, VALIDATION.LIVE_COMMENT_MAX))}
                placeholder="Write a live comment..."
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-100 focus:bg-white border border-transparent focus:border-emerald-600 text-sm text-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingChat || !chatInput.trim()}
                aria-label="Send live comment"
                className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {sendingChat ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Send</span>
              </button>
            </form>
          ) : (
            <div className="p-3 border-t border-slate-100 text-center text-xs text-slate-500">
              Live chat closed because this broadcast ended.
            </div>
          )}
        </div>

        {/* Live Gift Drawer & Coin Recharge Modal */}
        {liveGifts && (
          <>
            <LiveGiftDrawer
              open={giftDrawerOpen}
              hostName={activeStream.hostName}
              gifts={liveGifts.gifts}
              wallet={liveGifts.wallet}
              coinValueNgn={liveGifts.coinValueNgn}
              creatorSharePercent={liveGifts.creatorSharePercent}
              summary={streamGiftSummary}
              sending={liveGifts.busy}
              onClose={() => setGiftDrawerOpen(false)}
              onOpenRecharge={() => {
                setGiftDrawerOpen(false);
                setRechargeOpen(true);
              }}
              onSendGift={handleSendGift}
              onOpenDirectTip={hostProfile ? () => onOpenSendMoney(hostProfile) : undefined}
            />
            <CoinRechargeModal
              open={rechargeOpen}
              initialTab={coinModalTab}
              packs={liveGifts.packs}
              wallet={liveGifts.wallet}
              recharges={liveGifts.recharges}
              payouts={liveGifts.payouts}
              minBankPayoutNgn={liveGifts.minBankPayoutNgn}
              coinValueNgn={liveGifts.coinValueNgn}
              creatorSharePercent={liveGifts.creatorSharePercent}
              paymentMode={liveGifts.paymentMode}
              recharging={liveGifts.recharging}
              converting={liveGifts.converting}
              withdrawing={liveGifts.withdrawing}
              error={liveGifts.error}
              info={liveGifts.info}
              onClose={() => setRechargeOpen(false)}
              onSelectPack={async (packId) => {
                await liveGifts.startCoinRecharge(packId);
              }}
              onVerifyRef={liveGifts.verifyCoinRechargeRef}
              onRefresh={() => void liveGifts.refreshBalance()}
              onConvertEarnings={liveGifts.convertEarningsToCoins}
              onWithdrawEarnings={liveGifts.withdrawEarningsToBank}
              onFetchBanks={liveGifts.fetchPayoutBanks}
              onResolveBank={liveGifts.resolvePayoutBank}
              onFetchLeaderboard={liveGifts.fetchLeaderboard}
              onOpenWallet={onOpenWallet}
            />
          </>
        )}
      </div>
    );
  }

  // --- LIVE LOBBY & MULTI-WINDOW STUDIO ---
  return (
    <div className="space-y-4 pb-24 lg:pb-10">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 shadow-2xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Radio className="w-5 h-5 text-rose-600" />
              <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900">
                JN Live Multi-Window Studio
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
              Broadcast solo, side-by-side split windows, or live video games with Camera + Screen
              PiP. Going Live unlocks at {minFollowers.toLocaleString()} followers/friends or{' '}
              {minMonths} months ({minDays} days) on JN CONNECT.
            </p>
          </div>
          <span className="text-xs font-mono-num font-bold text-rose-600 shrink-0">
            {activeLiveList.length} Live Now
          </span>
        </div>

        {/* Live Coins Balance & Recharge Strip */}
        {liveGifts && (
          <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Coins className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Live Coin Balance</p>
                  <p className="font-mono-num text-sm font-extrabold text-slate-900">
                    {liveGifts.wallet.coins.toLocaleString()} coins
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Gift className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Creator Gift Earnings</p>
                  <p className="font-mono-num text-sm font-extrabold text-emerald-800">
                    ₦{liveGifts.wallet.earnedNgn.toLocaleString('en-NG')}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setCoinModalTab('leaderboard');
                  setRechargeOpen(true);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-500" />
                <span>Leaders</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCoinModalTab('cashout');
                  setRechargeOpen(true);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Cash Out</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCoinModalTab('recharge');
                  setRechargeOpen(true);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Recharge Coins</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {liveGifts?.info && (
        <div className="px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
          {liveGifts.info}
        </div>
      )}
      {liveGifts?.error && !rechargeOpen && (
        <div className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
          {liveGifts.error}
        </div>
      )}

      {/* Go Live Studio OR Dual Eligibility Gate */}
      {isEligible ? (
        <form
          onSubmit={handleStartLive}
          className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 space-y-4 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 text-emerald-600" />
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Go Live Studio Unlocked
              </h2>
            </div>
            <span className="text-xs font-mono-num font-semibold text-emerald-700 inline-flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              <span>
                {ownerBypass
                  ? 'Owner Live Access Verified'
                  : eligibleByFollowers && eligibleByAge
                  ? `${followersCount.toLocaleString()} followers · ${accountAgeDays}d member`
                  : eligibleByFollowers
                  ? `${followersCount.toLocaleString()} followers (2,000+ goal met)`
                  : `${accountAgeDays} days (${minMonths}+ months member)`}
              </span>
            </span>
          </div>

          {/* Pre-Flight Permissions Request Panel */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Device Permissions for Going Live</span>
              </div>
              <button
                type="button"
                onClick={() => void requestCameraAndMicPermission('both')}
                disabled={requestingPerm !== null}
                className="min-h-[34px] px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {requestingPerm === 'both' ? 'Requesting...' : 'Allow Camera & Mic'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => void requestCameraAndMicPermission('camera')}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-emerald-500 flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Camera className="w-4 h-4 text-slate-700 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900 truncate">Camera</span>
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                    camPerm === 'granted'
                      ? 'bg-emerald-50 text-emerald-700'
                      : camPerm === 'denied'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {camPerm === 'granted' ? 'Ready' : camPerm === 'denied' ? 'Blocked' : 'Ask'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void requestCameraAndMicPermission('mic')}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-emerald-500 flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Mic className="w-4 h-4 text-slate-700 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900 truncate">Microphone</span>
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                    micPerm === 'granted'
                      ? 'bg-emerald-50 text-emerald-700'
                      : micPerm === 'denied'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {micPerm === 'granted' ? 'Ready' : micPerm === 'denied' ? 'Blocked' : 'Ask'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  localGameEnabled ? stopGameStream() : void requestGameScreenCapture(false)
                }
                disabled={gamePerm === 'unsupported'}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-emerald-500 flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-60"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Gamepad2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900 truncate">Game Screen</span>
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                    localGameEnabled
                      ? 'bg-emerald-600 text-white'
                      : gamePerm === 'unsupported'
                      ? 'bg-slate-100 text-slate-500'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {localGameEnabled
                    ? 'Active'
                    : gamePerm === 'unsupported'
                    ? 'APK / PC'
                    : 'Share'}
                </span>
              </button>
            </div>
          </div>

          {studioError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {studioError}
            </div>
          )}

          <div>
            <label htmlFor="live-title-input" className="block text-xs font-semibold text-slate-700 mb-1">
              Broadcast Title
            </label>
            <input
              id="live-title-input"
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value.slice(0, VALIDATION.LIVE_TITLE_MAX))}
              placeholder="What are you going live about today?"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-100 focus:bg-white border border-slate-200 focus:border-emerald-600 text-sm text-slate-900 focus:outline-none"
            />
          </div>

          {/* Multi-Window Layout Picker */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Multi-Window Stage Layout
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {LIVE_LAYOUT_MODES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLayoutDraft(opt.id)}
                  className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                    layoutDraft === opt.id
                      ? 'border-emerald-600 bg-emerald-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{opt.label}</span>
                    {opt.id !== 'solo' && <Monitor className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {(layoutDraft !== 'solo' || topicDraft === 'Sports & Gaming' || localGameEnabled) && (
            <div>
              <label htmlFor="live-game-title" className="block text-xs font-semibold text-slate-700 mb-1">
                Video Game / Window Title (Optional)
              </label>
              <input
                id="live-game-title"
                type="text"
                value={gameTitleDraft}
                onChange={(e) =>
                  setGameTitleDraft(e.target.value.slice(0, VALIDATION.LIVE_GAME_TITLE_MAX))
                }
                placeholder="e.g., EA FC Mobile, CODM, Valorant, Live Q&A..."
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-100 focus:bg-white border border-slate-200 focus:border-emerald-600 text-sm text-slate-900 focus:outline-none"
              />
            </div>
          )}

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">Topic</span>
            <div className="flex flex-wrap gap-1.5">
              {LIVE_TOPICS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => setTopicDraft(topic)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    topicDraft === topic
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {topic}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={startingLive || titleDraft.trim().length < VALIDATION.LIVE_TITLE_MIN}
            className="w-full min-h-[46px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            {startingLive ? <Loader2 className="w-4 h-4 animate-spin" /> : <Radio className="w-4 h-4" />}
            <span>{startingLive ? 'Starting Live Studio...' : 'Start Live Broadcast'}</span>
          </button>
        </form>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 space-y-3.5 shadow-2xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  Go Live Requires {minFollowers.toLocaleString()} Followers OR {minMonths} Months Account Age
                </h2>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  You unlock live video broadcasting as soon as you reach{' '}
                  <strong>{minFollowers.toLocaleString()} followers/friends</strong> or once your
                  JN CONNECT account turns <strong>{minMonths} months ({minDays} days)</strong>{' '}
                  old. Meanwhile, you can watch, chat, react, and tip any live creator right now.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Followers / Friends</span>
                </span>
                <span className="font-mono-num font-bold text-slate-900">
                  {followersCount.toLocaleString()} / {minFollowers.toLocaleString()} ({followersRemaining.toLocaleString()} more)
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${Math.max(followersPercent, followersCount > 0 ? 2 : 0)}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Account Age ({minMonths} Months)</span>
                </span>
                <span className="font-mono-num font-bold text-slate-900">
                  {accountAgeDays} / {minDays} days ({daysRemaining} days left)
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-slate-800 transition-all duration-300"
                  style={{ width: `${Math.max(agePercent, accountAgeDays > 0 ? 2 : 0)}%` }}
                />
              </div>
            </div>
          </div>

          {shareFeedback && <p className="text-xs text-emerald-700 font-medium">{shareFeedback}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onOpenCompose('video')}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Film className="w-4 h-4" />
              <span>Post a Reel to Grow</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShareProfile()}
              className="min-h-[42px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>Share Your Profile</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Live Broadcasts */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display text-sm font-bold text-slate-900">Live Now</h2>
          <span className="text-xs text-slate-500 font-mono-num">{activeLiveList.length} active</span>
        </div>

        {activeLiveList.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200/85 p-8 text-center shadow-2xs">
            <Radio className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-bold text-slate-900">Nobody is live right now</p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
              When a creator with {minFollowers.toLocaleString()}+ followers or {minMonths}+ months
              on JN CONNECT starts a live broadcast, it will appear here immediately for everyone to watch.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {activeLiveList.map((stream) => {
              const isMine = stream.hostUid === currentUser.uid;
              const hostProf = profileMap.get(stream.hostUid);
              return (
                <article
                  key={stream.id}
                  className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden shadow-2xs flex flex-col justify-between"
                >
                  <div className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => hostProf && onViewProfile(hostProf)}
                        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                      >
                        <Avatar src={stream.hostAvatar} name={stream.hostName} size="md" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{stream.hostName}</p>
                          <p className="text-xs text-slate-500 truncate">
                            @{stream.hostHandle} · {stream.hostFollowersCount.toLocaleString()} followers
                          </p>
                        </div>
                      </button>

                      <span className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold tracking-wide shrink-0">
                        LIVE
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-slate-900 line-clamp-2">{stream.title}</h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                        <span>{stream.topic}</span>
                        {stream.layoutMode && stream.layoutMode !== 'solo' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 font-semibold">Multi-Window</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{stream.viewerCount} watching</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{stream.likesCount} likes</span>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 pb-4">
                    <button
                      type="button"
                      onClick={() => setActiveStreamId(stream.id)}
                      className="w-full min-h-[42px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Radio className="w-4 h-4 text-rose-400" />
                      <span>{isMine ? 'Return to Studio' : 'Watch Live'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Ended Broadcasts */}
      {recentEndedList.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <h2 className="font-display text-sm font-bold text-slate-900 px-1">Recent Broadcasts</h2>
          <div className="bg-white rounded-2xl border border-slate-200/85 divide-y divide-slate-100 shadow-2xs">
            {recentEndedList.map((stream) => (
              <div key={stream.id} className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={stream.hostAvatar} name={stream.hostName} size="sm" />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">{stream.title}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {stream.hostName} · {stream.topic} · {formatRelativeTime(stream.updatedAt)} ·{' '}
                      {stream.likesCount.toLocaleString()} likes
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveStreamId(stream.id)}
                  className="min-h-[36px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold shrink-0 cursor-pointer"
                >
                  View Chat
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {liveGifts && (
        <CoinRechargeModal
          open={rechargeOpen}
          initialTab={coinModalTab}
          packs={liveGifts.packs}
          wallet={liveGifts.wallet}
          recharges={liveGifts.recharges}
          payouts={liveGifts.payouts}
          minBankPayoutNgn={liveGifts.minBankPayoutNgn}
          coinValueNgn={liveGifts.coinValueNgn}
          creatorSharePercent={liveGifts.creatorSharePercent}
          paymentMode={liveGifts.paymentMode}
          recharging={liveGifts.recharging}
          converting={liveGifts.converting}
          withdrawing={liveGifts.withdrawing}
          error={liveGifts.error}
          info={liveGifts.info}
          onClose={() => setRechargeOpen(false)}
          onSelectPack={async (packId) => {
            await liveGifts.startCoinRecharge(packId);
          }}
          onVerifyRef={liveGifts.verifyCoinRechargeRef}
          onRefresh={() => void liveGifts.refreshBalance()}
          onConvertEarnings={liveGifts.convertEarningsToCoins}
          onWithdrawEarnings={liveGifts.withdrawEarningsToBank}
          onFetchBanks={liveGifts.fetchPayoutBanks}
          onResolveBank={liveGifts.resolvePayoutBank}
          onFetchLeaderboard={liveGifts.fetchLeaderboard}
          onOpenWallet={onOpenWallet}
        />
      )}
    </div>
  );
}
