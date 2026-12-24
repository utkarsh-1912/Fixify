"use client";

import { useEffect, useState, useRef, useCallback, use } from "react";
import { useRouter } from "next/navigation";
import { v4 as uuid } from "uuid";
import {
  MessageSquare,
  Send,
  Lock,
  Users,
  CheckCircle,
  Wifi,
  WifiOff,
  LogOut,
  Trash2,
  Shield,
  Key,
  Eye,
  EyeOff,
  Terminal,
  Pin,
  Smile,
  Volume2,
  VolumeX,
  Info,
  Hash,
  X,
  Menu,
  MoreVertical,
  Share2,
  FileJson,
  RotateCcw
} from "lucide-react";
import { encryptMessage, decryptMessage, validatePassphrase } from "@/lib/chatCrypto";
import { inspectWorkstate, applyWorkstate, undoWorkstate, hasBackup } from "@/lib/workstate";
import { clearCustomDialectCache } from "@/lib/dialect";
import SohVisualizer from "@/components/SohVisualizer";
import Overlay from '@/components/Overlay';

const reactionEmojis = ["👍", "😂", "❤️", "🔥", "😢"];

const emojiCategories = {
  Smileys: ["😄", "😂", "🤣", "😊", "😍", "😉", "🤔", "👀", "🥳", "😎", "😴", "😭"],
  Gestures: ["👍", "👎", "👏", "🙌", "🎉", "🔥", "❤️", "✨", "🤝", "💪", "🙏", "✌️"],
  Tech: ["💡", "🚀", "💯", "🔔", "⚠️", "❌", "✔️", "💬", "💻", "🔒", "⚙️", "📈"]
};

const emojiList = [
  { char: "😄", name: "smile happy laugh joy grimm" },
  { char: "😂", name: "joy laugh tears crying happy" },
  { char: "🤣", name: "rofl laugh roll floor" },
  { char: "😊", name: "smile happy blush sweet" },
  { char: "😍", name: "heart eyes love adore kiss" },
  { char: "😉", name: "wink subtle tease blink" },
  { char: "🤔", name: "think wonder question ponder suspect" },
  { char: "👀", name: "eyes watch look see search" },
  { char: "🥳", name: "party celebrate hat horn balloon" },
  { char: "😎", name: "cool sunglasses shades slick style" },
  { char: "😴", name: "sleep tired zzz snore rest" },
  { char: "😭", name: "cry sob sad tears pain" },
  
  { char: "👍", name: "thumbsup ok correct yes approve good like" },
  { char: "👎", name: "thumbsdown bad no reject dislike" },
  { char: "👏", name: "clap applaud hands congrats bravo" },
  { char: "🙌", name: "raise hands celebrate hooray success" },
  { char: "🎉", name: "tada party celebrate ribbon confetti" },
  { char: "🔥", name: "fire hot flame trend lit spark" },
  { char: "❤️", name: "heart love red emotion" },
  { char: "✨", name: "sparkles shiny clean new magic" },
  { char: "🤝", name: "handshake partner deal agree meet" },
  { char: "💪", name: "muscle strong power bicep fit" },
  { char: "🙏", name: "pray please thanks bless respect hands" },
  { char: "✌️", name: "peace sign victory two" },

  { char: "💡", name: "idea lightbulb smart bright electricity" },
  { char: "🚀", name: "rocket launch speed fast up space flight" },
  { char: "💯", name: "hundred perfect score A+ high rank" },
  { char: "🔔", name: "bell ring notification alert sound" },
  { char: "⚠️", name: "warning alert danger caution check" },
  { char: "❌", name: "cross red wrong no delete cancel close" },
  { char: "✔️", name: "check mark green correct pass select" },
  { char: "💬", name: "chat speech bubble talk text message speak" },
  { char: "💻", name: "computer laptop code tech programming monitor" },
  { char: "🔒", name: "lock secure key encrypt secret shield" },
  { char: "⚙️", name: "gear setup options settings tools configure" },
  { char: "📈", name: "chart growth up analysis statistics data" }
];

export default function RoomChatPage({ params }) {
  const resolvedParams = use(params);
  const roomId = resolvedParams.roomId.trim().toLowerCase();
  
  const router = useRouter();

  // Lobby/Creds state (prefilled if dynamic route page loads directly)
  const [secretKey, setSecretKey] = useState("");
  const [username, setUsername] = useState("Jammie");
  const [isJoined, setIsJoined] = useState(false);
  const [recentRooms, setRecentRooms] = useState([]);
  const [showSecretKey, setShowSecretKey] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  
  // Workspace UI states
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [showPinnedDrawer, setShowPinnedDrawer] = useState(false);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);

  // Workspace state sharing states
  const [showStateShareModal, setShowStateShareModal] = useState(false);
  const [shareDialect, setShareDialect] = useState(true);
  const [shareTasks, setShareTasks] = useState(true);
  const [shareWhiteboard, setShareWhiteboard] = useState(false);
  const [appliedStates, setAppliedStates] = useState({});

  // Track mobile vs desktop
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  
  // Custom picker & reaction states
  const [soundType, setSoundType] = useState("chime");
  const [emojiSearch, setEmojiSearch] = useState("");
  const [selectedEmojiTab, setSelectedEmojiTab] = useState("Smileys");
  const [activeReactionMsgId, setActiveReactionMsgId] = useState(null);
  const [reactionSearch, setReactionSearch] = useState("");
  const [flashedMessageId, setFlashedMessageId] = useState(null);
  // Tap-to-show reaction tray for touch devices
  const [tappedMessageId, setTappedMessageId] = useState(null);

  // Active user identity tracker
  const [userId] = useState(() => {
    if (typeof window !== "undefined") {
      const savedUid = localStorage.getItem("fixify-chat-userId");
      if (savedUid) return savedUid;
      const newUid = uuid();
      localStorage.setItem("fixify-chat-userId", newUid);
      return newUid;
    }
    return uuid();
  });

  // Chat message & polling states
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isPollingActive, setIsPollingActive] = useState(false);
  const [analytics, setAnalytics] = useState({
    present: [],
    left: [],
    history: [],
  });

  // Refs for audio and auto-scroll proximity check
  const chatEndRef = useRef(null);
  const messageContainerRef = useRef(null);
  const prevMessagesLength = useRef(0);
  const lastMessageIdRef = useRef(null);
  const pollingRef = useRef(null);
  const inputRef = useRef(null);
  const isFetchingRef = useRef(false);

  // Decryption is async (WebCrypto), so results are cached per message id and recomputed when the key/room changes.
  const decryptCtx = `${roomId}\n${secretKey}`;
  const [decrypted, setDecrypted] = useState({ ctx: '', byId: {} });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sameCtx = decrypted.ctx === decryptCtx;
      const base = sameCtx ? decrypted.byId : {};
      const todo = messages.filter((m) => !(m.id in base));
      if (sameCtx && todo.length === 0) return;
      const entries = await Promise.all(todo.map(async (m) => [m.id, await decryptMessage(m.text, secretKey, roomId)]));
      if (!cancelled) setDecrypted({ ctx: decryptCtx, byId: { ...base, ...Object.fromEntries(entries) } });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, decryptCtx]);
  const decryptedFor = (m) => {
    const r = decrypted.ctx === decryptCtx ? decrypted.byId[m.id] : undefined;
    return r ? r.text : '…';
  };
  // Messages from the old unauthenticated cipher can be read but never trusted to change your workspace.
  const isLegacyMessage = (m) => {
    const r = decrypted.ctx === decryptCtx ? decrypted.byId[m.id] : undefined;
    return !!(r && r.legacy);
  };
  const encryptOrAlert = async (plaintext) => {
    try {
      return await encryptMessage(plaintext, secretKey, roomId);
    } catch (err) {
      alert(err.message);
      return null;
    }
  };

  // Load configuration on mount & instant cache restoration
  useEffect(() => {
    if (typeof window === 'undefined') return;
    
    const savedRoom = localStorage.getItem('fixify-chat-roomId');
    // The old shared default key is never reused: every room needs a key the user chose.
    const rawKey = localStorage.getItem('fixify-chat-secretKey') || "";
    const savedKey = rawKey === "fix-sec-key-101" ? "" : rawKey;
    const savedUser = localStorage.getItem('fixify-chat-username') || "Jammie";
    const savedIsJoined = localStorage.getItem('fixify-chat-isJoined') === 'true';

    setSecretKey(savedKey);
    setUsername(savedUser);

    const savedMute = localStorage.getItem('fixify-chat-isMuted');
    if (savedMute) setIsMuted(savedMute === 'true');
    const savedSoundType = localStorage.getItem('fixify-chat-soundType') || "chime";
    setSoundType(savedSoundType);

    const savedRecent = localStorage.getItem('fixify-chat-recentRooms');
    if (savedRecent) {
      try {
        setRecentRooms(JSON.parse(savedRecent));
      } catch (err) {}
    } else {
      setRecentRooms([roomId]);
    }

    // Instant local cache restore for fast zero-delay room entry
    const cachedMsgs = localStorage.getItem(`fixify_chat_cache_${roomId}`);
    if (cachedMsgs) {
      try {
        setMessages(JSON.parse(cachedMsgs));
      } catch (e) {}
    }

    // Auto join if room matches
    if (savedIsJoined && savedRoom === roomId && savedUser) {
      setIsJoined(true);
    } else {
      setIsJoined(false);
    }

    setIsLoaded(true);
  }, [roomId]);

  // Cache message list helper
  const saveCache = useCallback((targetRoom, msgs) => {
    localStorage.setItem(`fixify_chat_cache_${targetRoom}`, JSON.stringify(msgs));
  }, []);

  // Web Audio API synthesised sound effects (zero external dependencies)
  const playSound = useCallback((soundMode) => {
    if (isMuted) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      
      if (soundMode === "sent") {
        // Subtle tactile click/tap sound for sending
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(400, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(80, ctx.currentTime + 0.05);
        gain.gain.setValueAtTime(0.03, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.05);
        return;
      }

      // Incoming notification sounds based on soundType state
      const type = soundType || "chime";
      if (type === "bubble") {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(600, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1200, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.04, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
      } else if (type === "retro") {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(300, ctx.currentTime);
        osc.frequency.setValueAtTime(600, ctx.currentTime + 0.06);
        osc.frequency.setValueAtTime(900, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.02, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.2);
      } else {
        // Default "chime"
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc1.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.12); // G5
        
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(659.25, ctx.currentTime); // E5
        osc2.frequency.exponentialRampToValueAtTime(1046.50, ctx.currentTime + 0.12); // C6
        
        gain.gain.setValueAtTime(0.05, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
        
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        
        osc1.start();
        osc2.start();
        osc1.stop(ctx.currentTime + 0.22);
        osc2.stop(ctx.currentTime + 0.22);
      }
    } catch (e) {
      console.warn("Failed to play audio chime:", e);
    }
  }, [isMuted, soundType]);

  // Fetch messages handler with request concurrency guard
  const fetchMessages = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    try {
      const res = await fetch(
        `/chat/api/messages?roomId=${encodeURIComponent(roomId)}&userId=${userId}&username=${encodeURIComponent(username)}`
      );
      if (res.ok) {
        const data = await res.json();
        if (data.messages) {
          setMessages((prev) => {
            if (prev.length !== data.messages.length || (prev.length > 0 && prev[prev.length - 1].id !== data.messages[data.messages.length - 1].id)) {
              return data.messages;
            }
            // Deep check for reaction updates
            if (JSON.stringify(prev) !== JSON.stringify(data.messages)) {
              return data.messages;
            }
            return prev;
          });
          saveCache(roomId, data.messages);
        }
        if (data.rooms) {
          setRecentRooms((prev) => {
            const merged = Array.from(new Set([roomId, ...prev, ...data.rooms])).slice(0, 15);
            localStorage.setItem('fixify-chat-recentRooms', JSON.stringify(merged));
            return merged;
          });
        }
        if (data.analytics) {
          setAnalytics(data.analytics);
        }
        setIsPollingActive(true);
      } else {
        setIsPollingActive(false);
      }
    } catch (err) {
      console.error("Failed to fetch messages:", err);
      setIsPollingActive(false);
    } finally {
      isFetchingRef.current = false;
    }
  }, [roomId, userId, username, saveCache]);

  const [isTabVisible, setIsTabVisible] = useState(true);

  // Monitor visibility state to throttle polling in background
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      setIsTabVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Start polling loop when room is joined
  useEffect(() => {
    if (!isLoaded || !isJoined) return;

    fetchMessages();

    if (pollingRef.current) clearInterval(pollingRef.current);
    const pollInterval = isTabVisible ? 2000 : 15000;
    pollingRef.current = setInterval(fetchMessages, pollInterval);

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [roomId, username, isLoaded, isJoined, fetchMessages, isTabVisible]);

  // Keep recent rooms directory sync
  const addRecentRoom = useCallback((roomName) => {
    setRecentRooms((prev) => {
      const filtered = prev.filter((r) => r !== roomName);
      const updated = [roomName, ...filtered].slice(0, 8);
      localStorage.setItem('fixify-chat-recentRooms', JSON.stringify(updated));
      return updated;
    });
  }, []);

  // Switch Room action
  const switchRoom = async (newRoom) => {
    const room = newRoom.trim().toLowerCase();
    if (!room || room === roomId) return;
    
    // Notify server of leave
    try {
      await fetch("/chat/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "leave",
          roomId,
          userId,
          username
        })
      });
    } catch (e) {}

    localStorage.setItem('fixify-chat-roomId', room);
    addRecentRoom(room);
    router.push(`/chat/${room}`);
  };

  // Join Action
  const joinChatRoom = () => {
    if (!username.trim() || !secretKey.trim()) return;
    if (typeof window !== "undefined") {
      localStorage.setItem("fixify-chat-roomId", roomId);
      localStorage.setItem("fixify-chat-secretKey", secretKey.trim());
      localStorage.setItem("fixify-chat-username", username.trim());
      localStorage.setItem("fixify-chat-isJoined", "true");
      addRecentRoom(roomId);
    }
    setIsJoined(true);
  };

  // Share Workspace State function
  const handleShareState = async () => {
    const payload = {};
    if (shareDialect) {
      payload.dialect = localStorage.getItem('fixify-custom-dialect') || null;
    }
    if (shareTasks) {
      payload.tasks = localStorage.getItem('fixify-kanban-tasks') || null;
    }
    if (shareWhiteboard) {
      payload.whiteboard = localStorage.getItem('fixify-whiteboard-data') || null;
    }

    const payloadStr = `[WORKSTATE]:${JSON.stringify(payload)}`;
    const encryptedText = await encryptOrAlert(payloadStr);
    if (!encryptedText) return;
    const msg = {
      id: uuid(),
      sender: username,
      senderId: userId,
      text: encryptedText,
      timestamp: new Date().toISOString(),
      reactions: {},
      isPinned: false,
      roomId
    };

    // Optimistic UI updates
    setMessages((prev) => {
      const updated = [...prev, msg];
      saveCache(roomId, updated);
      return updated;
    });
    playSound("sent");
    setShowStateShareModal(false);

    try {
      await fetch("/chat/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          roomId,
          message: msg
        })
      });
      fetchMessages();
    } catch (err) {
      console.error("Failed to share workspace state:", err);
    }
  };

  // Import Workspace State function. Everything in a bundle comes from another person, so it is validated,
  // confirmed by the user, and applied with a backup that "Undo import" can restore.
  const handleImportState = (message, decryptedText, legacy) => {
    if (legacy) {
      alert("This bundle was sent with the old unauthenticated cipher, so it can't be imported. Ask the sender to share it again.");
      return;
    }
    const result = inspectWorkstate(decryptedText);
    if (!result.ok) {
      alert("Cannot import this bundle: " + result.error);
      return;
    }
    const labels = { dialect: "Custom dialect", tasks: "Kanban board", whiteboard: "Whiteboard" };
    const lines = Object.entries(result.accepted).map(([k, v]) => "  • " + labels[k] + ": " + v.summary);
    const skipped = Object.entries(result.rejected).map(([k, e]) => "  • " + labels[k] + " (skipped: " + e + ")");
    const ok = window.confirm(
      "Apply the workspace bundle from " + message.sender + "?\n\nThis REPLACES your current:\n" + lines.join("\n") +
      (skipped.length ? "\n\nNot imported:\n" + skipped.join("\n") : "") +
      "\n\nYour current data is backed up first and can be restored with \"Undo import\"."
    );
    if (!ok) return;
    const applied = applyWorkstate(localStorage, result.accepted);
    if (!applied.ok) {
      alert(applied.error);
      return;
    }
    if (result.accepted.dialect) clearCustomDialectCache();
    setAppliedStates(prev => ({ ...prev, [message.id]: true }));
  };

  const handleUndoImport = (msgId) => {
    const r = undoWorkstate(localStorage);
    if (!r.ok) {
      alert(r.error);
      return;
    }
    clearCustomDialectCache();
    setAppliedStates(prev => ({ ...prev, [msgId]: false }));
  };

  // Send message function
  const sendMessage = async () => {
    if (!input.trim()) return;

    const encryptedText = await encryptOrAlert(input.trim());
    if (!encryptedText) return;
    const msg = {
      id: uuid(),
      sender: username,
      senderId: userId,
      text: encryptedText,
      timestamp: new Date().toISOString(),
      reactions: {},
      isPinned: false,
      roomId
    };

    // Optimistic UI updates
    setMessages((prev) => {
      const updated = [...prev, msg];
      saveCache(roomId, updated);
      return updated;
    });
    setInput("");
    playSound("sent");

    try {
      await fetch("/chat/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          roomId,
          message: msg
        })
      });
      fetchMessages();
    } catch (err) {
      console.error("Failed to send message:", err);
    }
  };

  // Reaction handler
  const handleReaction = async (msgId, emoji) => {
    // Optimistic update
    setMessages((prev) => {
      const updated = prev.map((m) => {
        if (m.id === msgId) {
          const reactions = { ...m.reactions };
          const users = reactions[emoji] || [];
          if (!users.includes(username)) {
            reactions[emoji] = [...users, username];
          } else {
            // Remove user reaction
            reactions[emoji] = users.filter((u) => u !== username);
            if (reactions[emoji].length === 0) {
              delete reactions[emoji];
            }
          }
          return { ...m, reactions };
        }
        return m;
      });
      saveCache(roomId, updated);
      return updated;
    });

    try {
      await fetch("/chat/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "react",
          roomId,
          msgId,
          emoji,
          username
        })
      });
      fetchMessages();
    } catch (err) {
      console.error("Failed to react to message:", err);
    }
  };

  // Pin/Unpin message handler
  const handleTogglePin = async (msgId) => {
    setMessages(prev => {
      const updated = prev.map(m => m.id === msgId ? { ...m, isPinned: !m.isPinned } : m);
      saveCache(roomId, updated);
      return updated;
    });

    try {
      await fetch("/chat/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pin",
          roomId,
          msgId
        })
      });
      fetchMessages();
    } catch (err) {
      console.error("Failed to toggle pin state:", err);
    }
  };

  // Clear chat trigger
  const clearChatHistory = async () => {
    setMessages([]);
    saveCache(roomId, []);

    try {
      await fetch("/chat/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "clear",
          roomId,
          userId
        })
      }).then(async (res) => {
        if (!res.ok) alert((await res.json().catch(() => ({}))).error || "Could not clear the room.");
      });
      fetchMessages();
    } catch (err) {
      console.error("Failed to clear chat history:", err);
    }
  };

  // Logout/leave
  const handleLeaveRoom = async () => {
    try {
      await fetch("/chat/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "leave",
          roomId,
          userId,
          username
        })
      });
    } catch (e) {}
    
    setIsJoined(false);
    if (typeof window !== "undefined") {
      localStorage.setItem("fixify-chat-isJoined", "false");
    }
    router.push("/chat");
  };

  // Delete channel data and remove from sidebar recent list
  const deleteChannel = async (e, roomToDelete) => {
    e.stopPropagation();
    
    const confirmDelete = window.confirm(`Are you sure you want to delete and wipe channel #${roomToDelete}?`);
    if (!confirmDelete) return;

    try {
      // 1. Notify server to delete database history and presence for this room
      await fetch("/chat/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete_room",
          roomId: roomToDelete,
          userId
        })
      }).then(async (res) => {
        if (!res.ok) alert((await res.json().catch(() => ({}))).error || "Could not delete the room.");
      });

      // 2. Remove from recent rooms local state and storage
      setRecentRooms((prev) => {
        const updated = prev.filter((r) => r !== roomToDelete);
        localStorage.setItem('fixify-chat-recentRooms', JSON.stringify(updated));
        
        // 3. If we deleted the current active room, redirect
        if (roomToDelete === roomId) {
          if (updated.length > 0) {
            router.push(`/chat/${updated[0]}`);
          } else {
            localStorage.setItem('fixify-chat-isJoined', 'false');
            router.push('/chat');
          }
        }
        return updated;
      });

    } catch (err) {
      console.error("Failed to delete room:", err);
    }
  };

  // Auto scroll logic
  useEffect(() => {
    const container = messageContainerRef.current;
    if (!container) return;

    const isNewMessage = messages.length > prevMessagesLength.current;
    prevMessagesLength.current = messages.length;

    if (messages.length > 0) {
      const lastMsg = messages[messages.length - 1];
      
      if (lastMessageIdRef.current && lastMessageIdRef.current !== lastMsg.id) {
        if (lastMsg.senderId !== userId) {
          playSound("incoming");
        }
      }
      lastMessageIdRef.current = lastMsg.id;

      if (isNewMessage) {
        const isOwnMessage = lastMsg?.senderId === userId;
        const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 180;

        if (isOwnMessage || isNearBottom) {
          chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }
      }
    }
  }, [messages, userId, playSound]);

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  const handleUsernameChange = (val) => {
    setUsername(val);
    if (typeof window !== "undefined") localStorage.setItem("fixify-chat-username", val);
  };

  const handleSecretKeyChange = (val) => {
    setSecretKey(val);
    if (typeof window !== "undefined") localStorage.setItem("fixify-chat-secretKey", val);
  };

  const handleSoundTypeChange = (val) => {
    setSoundType(val);
    if (typeof window !== "undefined") localStorage.setItem("fixify-chat-soundType", val);
  };

  const toggleMute = () => {
    const nextMuteState = !isMuted;
    setIsMuted(nextMuteState);
    if (typeof window !== "undefined") localStorage.setItem("fixify-chat-isMuted", nextMuteState.toString());
  };

  const jumpToMessage = (msgId) => {
    setShowPinnedDrawer(false);
    setTimeout(() => {
      const element = document.getElementById(`chat-msg-${msgId}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
        setFlashedMessageId(msgId);
        setTimeout(() => {
          setFlashedMessageId(null);
        }, 2000);
      }
    }, 150);
  };

  const handleInsertEmoji = (emoji) => {
    const inputEl = inputRef.current;
    if (!inputEl) {
      setInput(prev => prev + emoji);
      setIsEmojiPickerOpen(false);
      return;
    }

    const start = inputEl.selectionStart;
    const end = inputEl.selectionEnd;
    const text = inputEl.value;
    const before = text.substring(0, start);
    const after = text.substring(end, text.length);

    setInput(before + emoji + after);
    setIsEmojiPickerOpen(false);

    setTimeout(() => {
      inputEl.focus();
      inputEl.selectionStart = inputEl.selectionEnd = start + emoji.length;
    }, 10);
  };

  // Tap handler for mobile — toggles reaction tray on tap
  const handleMessageTap = (msgId) => {
    if (!isMobile) return;
    setTappedMessageId(prev => prev === msgId ? null : msgId);
  };

  // Dismiss tapped message tray on outside tap
  useEffect(() => {
    if (!tappedMessageId || !isMobile) return;
    const handler = (e) => {
      const tray = document.getElementById(`reaction-tray-${tappedMessageId}`);
      const msg = document.getElementById(`chat-msg-${tappedMessageId}`);
      if (tray && !tray.contains(e.target) && msg && !msg.contains(e.target)) {
        setTappedMessageId(null);
      }
    };
    document.addEventListener("touchstart", handler);
    return () => document.removeEventListener("touchstart", handler);
  }, [tappedMessageId, isMobile]);

  const pinnedMessages = messages.filter(m => m.isPinned);

  if (!isLoaded) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-[var(--text-muted)] font-mono text-xs">
        Connecting to secured tunnel...
      </div>
    );
  }

  // ────────────────────────────────────────────────────────────────
  // LOBBY CARD: Render credentials login form if not joined
  // ────────────────────────────────────────────────────────────────
  if (!isJoined) {
    return (
      <div className="space-y-4 sm:space-y-6">
        <div className="fx-page-header">
          <div className="space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--foreground)' }}>
              Room Access Required
            </h1>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
              Enter room credentials to decrypt communication stream for room <span className="font-mono text-[var(--primary)] font-bold">#{roomId}</span>.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-center min-h-[40vh] sm:min-h-[45vh] p-2 sm:p-4">
          <div
            className="w-full max-w-md p-4 sm:p-6 rounded-xl space-y-5 sm:space-y-6 shadow-2xl"
            style={{ background: "var(--card)", border: "1px solid var(--border)" }}
          >
            <div className="text-center space-y-2">
              <div
                className="mx-auto h-11 w-11 sm:h-12 sm:w-12 rounded-xl flex items-center justify-center"
                style={{ background: "var(--primary-faint)", border: "1px solid var(--primary-border)" }}
              >
                <Shield className="h-5 w-5 sm:h-6 sm:w-6" style={{ color: "var(--primary)" }} />
              </div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight" style={{ color: "var(--foreground)", fontFamily: "var(--font-mono)" }}>
                Room Lobby: #{roomId}
              </h2>
              <p className="text-xs sm:text-xs text-[var(--text-muted)]">
                Provide decryption key and username to start messaging.
              </p>
            </div>
  
            <div style={{ borderTop: "1px solid var(--border)" }} />
  
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="fx-section-label">Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => handleUsernameChange(e.target.value)}
                  placeholder="e.g. Jammie"
                  className="w-full fx-input"
                />
              </div>

              <div className="space-y-1.5">
                <label className="fx-section-label flex items-center gap-1">
                  <Key className="h-3 w-3" /> Secret Decryption Key (E2EE)
                </label>
                <div className="relative">
                  <input
                    type={showSecretKey ? "text" : "password"}
                    value={secretKey}
                    onChange={(e) => handleSecretKeyChange(e.target.value)}
                    placeholder="Secret key (min 8 characters)..."
                    className="w-full fx-input pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecretKey(!showSecretKey)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors"
                  >
                    {showSecretKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              
              <button 
                onClick={joinChatRoom} 
                className="w-full fx-btn-primary justify-center font-bold"
                disabled={!username.trim() || !!validatePassphrase(secretKey)}
                title={validatePassphrase(secretKey) || undefined}
              >
                Join Secured Room
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ────────────────────────────────────────────────────────────────
  // SIDEBAR CONTENT (shared by desktop aside & mobile drawer)
  // ────────────────────────────────────────────────────────────────
  const sidebarContent = (
    <>
      {/* Sidebar Header */}
      <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: "var(--border)" }}>
        <div className="flex items-center gap-2">
          <Hash className="h-5 w-5" style={{ color: "var(--primary)" }} />
          <h2 className="text-xs font-bold uppercase tracking-wider font-mono" style={{ color: "var(--foreground)" }}>
            Chat Channels
          </h2>
        </div>
        {/* Close button — mobile only */}
        <button
          onClick={() => setIsSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors"
          title="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Channels List (Recent Rooms) */}
      <div className="space-y-2">
        <p className="text-xs uppercase tracking-wider font-mono text-[var(--text-muted)] font-bold px-1">
          Active Rooms
        </p>
        <div className="flex flex-col gap-1">
          {recentRooms.map((room) => {
            const isActive = room === roomId;
            return (
              <div
                key={room}
                className="group/channel relative w-full flex items-center"
              >
                <button
                  onClick={() => { switchRoom(room); setIsSidebarOpen(false); }}
                  className="flex-1 text-xs font-mono px-3 py-2.5 rounded-xl transition-all flex items-center justify-between text-left pr-8 cursor-pointer"
                  style={{
                    background: isActive ? "var(--primary-faint)" : "transparent",
                    border: isActive ? "1px solid var(--primary-border)" : "1px solid transparent",
                    color: isActive ? "var(--primary)" : "var(--text-muted)"
                  }}
                >
                  <span className="flex items-center gap-1.5 font-bold truncate">
                    <span># {room}</span>
                  </span>
                  {isActive && <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)] shrink-0 animate-pulse" />}
                </button>

                {/* Delete Button (visible on hover) */}
                <button
                  onClick={(e) => deleteChannel(e, room)}
                  className="absolute right-2 opacity-0 group-hover/channel:opacity-100 transition-opacity p-1 rounded hover:bg-[var(--card-hover)] hover:text-bad text-[var(--text-muted)] cursor-pointer"
                  title="Delete channel and database"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ borderTop: "1px solid var(--border)" }} />

      {/* Active Members list */}
      <div className="flex flex-col flex-1 min-h-[160px]">
        <p className="text-xs uppercase tracking-wider font-mono text-[var(--text-muted)] font-bold px-1 mb-2">
          Members online ({analytics.present.length})
        </p>
        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
          {analytics.present.map((u, i) => (
            <div key={i} className="flex items-center justify-between text-xs font-mono px-1">
              <span className="text-[var(--foreground)] font-medium flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-ok" />
                <span className="truncate max-w-[120px]">{u.username}</span>
                {u.username === username && <span className="opacity-60 text-xs font-bold">(You)</span>}
              </span>
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>online</span>
            </div>
          ))}
        </div>

        {analytics.left.length > 0 && (
          <div className="mt-4">
            <p className="text-xs uppercase tracking-wider font-mono text-[var(--text-muted)] font-bold px-1 mb-2">
              Offline ({analytics.left.length})
            </p>
            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1 opacity-60">
              {analytics.left.map((u, i) => (
                <div key={i} className="flex items-center justify-between text-xs font-mono px-1">
                  <span className="text-[var(--text-muted)] flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--border)]" />
                    <span className="truncate max-w-[120px]">{u.username}</span>
                  </span>
                  <span className="text-xs" style={{ color: "var(--text-muted)" }}>offline</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Quick actions at sidebar bottom */}
      <div className="md:hidden mt-auto pt-3 border-t space-y-2" style={{ borderColor: "var(--border)" }}>
        <button
          onClick={() => { setIsSidebarOpen(false); setShowInfoDrawer(true); }}
          className="w-full flex items-center gap-2 text-xs font-mono px-3 py-2 rounded-xl transition-all hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)]"
        >
          <Info className="h-3.5 w-3.5" /> Room Info
        </button>
        <button
          onClick={() => { setIsSidebarOpen(false); handleLeaveRoom(); }}
          className="w-full flex items-center gap-2 text-xs font-mono px-3 py-2 rounded-xl transition-all hover:bg-bad/10 text-bad/80 hover:text-bad"
        >
          <LogOut className="h-3.5 w-3.5" /> Leave Room
        </button>
      </div>
    </>
  );

  // ────────────────────────────────────────────────────────────────
  // ACTIVE CHAT VIEW
  // ────────────────────────────────────────────────────────────────
  return (
    <div
      className="flex max-w-screen-2xl mx-auto items-stretch relative gap-0 lg:gap-6"
      style={{ height: "calc(100dvh - 100px)" }}
    >

      {/* ── MOBILE SIDEBAR BACKDROP ── */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* ── LEFT SIDEBAR: static on desktop, slide-in drawer on mobile ── */}
      <aside
        className={[
          "flex flex-col gap-4 p-4 overflow-y-auto",
          // Desktop: static in flex row with rounded card
          "lg:static lg:translate-x-0 lg:w-72 lg:max-h-full lg:shrink-0 lg:z-auto lg:rounded-xl",
          // Mobile: fixed full-height drawer from left (no rounding on mobile)
          "fixed inset-y-0 left-0 z-40 w-[280px] max-w-[85vw] rounded-none",
          "transition-transform duration-300 ease-in-out",
          isSidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        ].join(" ")}
        style={{ border: "1px solid var(--border)", background: "var(--card)" }}
      >
        {sidebarContent}
      </aside>

      {/* ── RIGHT COLUMN: Active Chat Room Panel ── */}
      <section className="flex-1 flex flex-col h-full gap-0 sm:gap-3 relative min-w-0">

        {/* ─── HEADER BAR ─── */}
        <div
          className="px-3 py-2.5 sm:p-4 sm:rounded-xl flex items-center justify-between gap-2 shadow-sm shrink-0"
          style={{ border: "1px solid var(--border)", background: "var(--card)", borderRadius: isMobile ? "16px 16px 0 0" : undefined }}
        >
          {/* Left: hamburger + room info */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {/* Hamburger — mobile only */}
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-xl hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors shrink-0"
              title="Open channels sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Room identity */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <div
                  className="h-6 w-6 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center shrink-0"
                  style={{ background: "var(--primary-faint)", border: "1px solid var(--primary-border)" }}
                >
                  <Lock className="h-3 w-3 sm:h-4 sm:w-4" style={{ color: "var(--primary)" }} />
                </div>
                <h1 className="text-sm sm:text-lg font-bold tracking-tight truncate" style={{ color: "var(--foreground)" }}>
                  #{roomId}
                </h1>
              </div>

              {/* Status row — compact on mobile */}
              <div className="flex items-center gap-1.5 sm:gap-2 text-xs font-mono text-[var(--text-muted)] mt-1 md:mt-2">
                <span className="flex items-center gap-0.5">
                  <span
                    className="hidden sm:flex text-xs font-bold px-2 py-0.5 mr-1 rounded-full uppercase font-mono tracking-wider items-center gap-1 shrink-0"
                    style={{
                      background: "color-mix(in srgb, var(--ok) 8%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--ok) 20%, transparent)",
                      color: "var(--primary)"
                    }}
                  >
                    <CheckCircle className="h-3 w-3" /> E2EE
                  </span>
                  {isPollingActive ? (
                    <>
                      <Wifi className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-ok" />
                      <span className="text-ok text-xs">Live</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-warn" />
                      <span className="text-warn font-bold text-xs">Offline</span>
                    </>
                  )}
                </span>
                <span className="text-[var(--text-muted)] text-xs">·</span>
                <span className="flex items-center gap-0.5 text-[var(--primary)] font-semibold text-xs">
                  <Users className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
                  {analytics.present.length}
                </span>
              </div>
            </div>
          </div>

          {/* Right: action buttons */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* Pinned messages — always show icon if pinned exist */}
            {pinnedMessages.length > 0 && (
              <button
                onClick={() => setShowPinnedDrawer(true)}
                className="fx-btn-secondary px-1.5 sm:px-2.5 py-1.5 text-xs flex items-center gap-1"
                title="Pinned messages"
              >
                <Pin className="h-3.5 w-3.5 fill-[var(--primary)] text-[var(--primary)]" />
                <span className="hidden sm:inline text-[var(--primary)] font-semibold text-xs">{pinnedMessages.length}</span>
              </button>
            )}

            {/* Desktop-only buttons */}
            <div className="hidden sm:flex items-center gap-1.5">
            <button
              onClick={() => setShowInfoDrawer(true)}
              className="hidden sm:flex fx-btn-secondary items-center gap-1.5"
              title="View room configuration & logs"
            >
              <Info className="h-3.5 w-3.5 text-[var(--primary)]" /> <span className="hidden md:inline">Room Info</span>
            </button>
            <button
              onClick={clearChatHistory}
              className="hidden sm:flex fx-btn-secondary items-center gap-1.5"
            >
              <Trash2 className="h-3.5 w-3.5 text-bad" /> <span className="hidden md:inline">Clear</span>
            </button>
            <button
              onClick={handleLeaveRoom}
              className="hidden sm:flex fx-btn-secondary border-bad/20 text-bad hover:bg-bad/5 px-2.5 py-1.5 text-xs items-center gap-1.5"
              title="Leave room"
            >
              <LogOut className="h-3.5 w-3.5" /> <span className="hidden md:inline">Leave</span>
            </button>
            </div>

            {/* Mobile overflow menu */}
            <div className="relative sm:hidden">
              <button
                onClick={() => setShowHeaderMenu(!showHeaderMenu)}
                className="p-1.5 rounded-xl hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors"
                title="More options"
              >
                <MoreVertical className="h-5 w-5" />
              </button>

              {showHeaderMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowHeaderMenu(false)} />
                  <div
                    className="absolute right-0 top-full mt-1.5 z-40 w-48 rounded-xl p-1.5 shadow-2xl space-y-0.5"
                    style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                  >
                    <button
                      onClick={() => { setShowHeaderMenu(false); setShowInfoDrawer(true); }}
                      className="w-full flex items-center gap-2 text-xs font-mono px-3 py-2 rounded-lg hover:bg-[var(--card-hover)] text-[var(--foreground)] transition-colors"
                    >
                      <Info className="h-3.5 w-3.5 text-[var(--primary)]" /> Room Info
                    </button>
                    <button
                      onClick={() => { setShowHeaderMenu(false); clearChatHistory(); }}
                      className="w-full flex items-center gap-2 text-xs font-mono px-3 py-2 rounded-lg hover:bg-[var(--card-hover)] text-[var(--foreground)] transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-bad" /> Clear History
                    </button>
                    <button
                      onClick={() => { setShowHeaderMenu(false); toggleMute(); }}
                      className="w-full flex items-center gap-2 text-xs font-mono px-3 py-2 rounded-lg hover:bg-[var(--card-hover)] text-[var(--foreground)] transition-colors"
                    >
                      {isMuted ? <VolumeX className="h-3.5 w-3.5 text-bad" /> : <Volume2 className="h-3.5 w-3.5 text-[var(--primary)]" />}
                      {isMuted ? "Unmute" : "Mute"} Sounds
                    </button>
                    <div style={{ borderTop: "1px solid var(--border)", margin: "2px 0" }} />
                    <button
                      onClick={() => { setShowHeaderMenu(false); handleLeaveRoom(); }}
                      className="w-full flex items-center gap-2 text-xs font-mono px-3 py-2 rounded-lg hover:bg-bad/10 text-bad transition-colors"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Leave Room
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ─── MESSAGE STREAM ─── */}
        <div
          ref={messageContainerRef}
          className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4 sm:space-y-5 sm:rounded-xl min-h-0"
          style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: isMobile ? 0 : undefined }}
        >
          {messages.length === 0 && (
            <div
              className="flex flex-col items-center justify-center h-full py-10 rounded-xl"
              style={{ border: "2px dashed var(--border)", color: "var(--text-muted)" }}
            >
              <MessageSquare className="h-8 w-8 sm:h-10 sm:w-10 mb-3" style={{ color: "var(--text-faint)" }} />
              <p className="text-xs sm:text-sm text-center px-4">No messages in channel #{roomId} — start the conversation!</p>
              <p className="text-xs mt-1 opacity-70">All messages sent here are end-to-end encrypted.</p>
            </div>
          )}
          {messages.map((m) => {
            const isSelf = m.senderId === userId;
            const time = new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            const decryptedText = decryptedFor(m);
            const isDecryptionFailed = decryptedText.includes("Decryption Failed");
            const showTray = isMobile ? tappedMessageId === m.id : true;

            return (
              <div 
                key={m.id} 
                id={`chat-msg-${m.id}`} 
                className={`flex ${isSelf ? "justify-end" : "justify-start"} transition-all duration-500 rounded-xl relative group`}
                style={{
                  backgroundColor: flashedMessageId === m.id ? "color-mix(in srgb, var(--ok) 15%, transparent)" : "transparent",
                  boxShadow: flashedMessageId === m.id ? "0 0 0 2px var(--primary)" : "none",
                  padding: flashedMessageId === m.id ? "6px" : "0px",
                }}
                onClick={() => handleMessageTap(m.id)}
              >
                <div className="relative max-w-[85vw] sm:max-w-xl w-fit">
                  
                  {/* Pin label indicator */}
                  {m.isPinned && (
                    <span 
                      className="text-xs font-mono font-bold flex items-center gap-1 mb-0.5"
                      style={{ color: "var(--primary)" }}
                    >
                      <Pin className="h-2.5 w-2.5 fill-[var(--primary)]" /> Pinned message
                    </span>
                  )}

                  {/* Sender Name tag */}
                  {!isSelf && (
                    <span className="text-xs font-mono block mb-1 font-bold ml-1 text-ok">
                      {m.sender}
                    </span>
                  )}

                  {/* Message Bubble */}
                  <div
                    className="rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 break-words whitespace-pre-wrap shadow-sm relative"
                    style={{
                      background: isSelf ? "var(--primary)" : "var(--background)",
                      border: `1px solid ${isDecryptionFailed ? "rgba(239, 68, 68, 0.3)" : m.isPinned ? "var(--primary-border)" : isSelf ? "transparent" : "var(--border)"}`,
                      color: isDecryptionFailed ? "#f87171" : isSelf ? "var(--background)" : "var(--foreground)",
                      borderTopRightRadius: isSelf ? "4px" : undefined,
                      borderTopLeftRadius: !isSelf ? "4px" : undefined,
                      fontFamily: "var(--font-mono)",
                    }}
                  >
                    {decryptedText.startsWith("[WORKSTATE]:") ? (() => {
                      try {
                        const parsedState = JSON.parse(decryptedText.substring(12));
                        const isApplied = appliedStates[m.id];
                        return (
                          <div className="space-y-3.5 p-1 font-sans text-xs min-w-[200px]">
                            <div className="flex items-center gap-2 pb-2 border-b border-[var(--border)]">
                              <FileJson className="h-4.5 w-4.5 text-[var(--primary)] shrink-0" style={{ color: isSelf ? "var(--background)" : "var(--primary)" }} />
                              <div>
                                <h4 className="font-bold text-xs tracking-wide uppercase" style={{ color: isSelf ? "var(--background)" : "var(--foreground)" }}>Workspace State Share</h4>
                                <p className="text-xs" style={{ color: isSelf ? "rgba(0,0,0,0.5)" : "var(--text-muted)" }}>Encrypted workspace bundle</p>
                              </div>
                            </div>
                            
                            <div className="space-y-1 text-xs text-[var(--text-muted)]">
                              {parsedState.dialect && (
                                <div className="flex items-center gap-1.5 font-sans" style={{ color: isSelf ? "var(--background)" : "inherit" }}>
                                  <span className="text-ok font-bold">✓</span> Custom XML Dialect Config
                                </div>
                              )}
                              {parsedState.tasks && (
                                <div className="flex items-center gap-1.5 font-sans" style={{ color: isSelf ? "var(--background)" : "inherit" }}>
                                  <span className="text-ok font-bold">✓</span> Kanban Board Task Checklist
                                </div>
                              )}
                              {parsedState.whiteboard && (
                                <div className="flex items-center gap-1.5 font-sans" style={{ color: isSelf ? "var(--background)" : "inherit" }}>
                                  <span className="text-ok font-bold">✓</span> Whiteboard/Canvas Drawing State
                                </div>
                              )}
                            </div>

                            <button
                              disabled={isApplied || isLegacyMessage(m)}
                              onClick={() => handleImportState(m, decryptedText, isLegacyMessage(m))}
                              className={`w-full py-1.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${isApplied ? 'bg-ok/20 text-ok border border-ok/30' : isSelf ? 'bg-[var(--background)] text-[var(--background)] hover:bg-[var(--card-hover)] border border-[var(--border)]' : 'bg-[var(--primary-faint)] text-[var(--primary)] border border-[var(--primary-border)] hover:bg-[var(--primary-faint)]/80'}`}
                            >
                              {isApplied ? (
                                <>
                                  <CheckCircle className="h-3 w-3" /> Imported & Synced
                                </>
                              ) : (
                                <>
                                  <RotateCcw className="h-3 w-3" /> {isLegacyMessage(m) ? 'Import disabled (legacy cipher)' : 'Apply Workspace State'}
                                </>
                              )}
                            </button>
                            {isApplied && typeof window !== 'undefined' && hasBackup(localStorage) && (
                              <button
                                onClick={() => handleUndoImport(m.id)}
                                className="w-full py-1 px-3 rounded-lg text-xs font-bold border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--foreground)] cursor-pointer"
                              >
                                Undo import (restore my previous data)
                              </button>
                            )}
                          </div>
                        );
                      } catch (e) {
                        return <p className="text-xs sm:text-xs text-bad font-mono">Malformed Workstate Share Envelope</p>;
                      }
                    })() : (/^8=FIX\./i.test(decryptedText.trim()) || decryptedText.includes('\x01') || decryptedText.includes('\u0001') || (decryptedText.includes('|') && decryptedText.includes('8=FIX'))) ? (
                      <div className="space-y-1.5 mt-1 select-all">
                        <div className="text-xs font-bold text-indigo-400 uppercase tracking-wider mb-1 font-mono">FIX Message (SOH Visualizer):</div>
                        <SohVisualizer content={decryptedText} />
                      </div>
                    ) : (
                      <p className="text-xs sm:text-xs leading-relaxed">{decryptedText}</p>
                    )}
                    <div
                      className="text-xs mt-1 text-right"
                      style={{ color: isSelf ? "rgba(0,0,0,0.4)" : "var(--text-muted)" }}
                    >
                      {time}
                    </div>
                  </div>

                  {/* Reactions list */}
                  {m.reactions && Object.keys(m.reactions).length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5 text-xs justify-end select-none">
                      {Object.entries(m.reactions).map(([emoji, users]) => (
                        <span
                          key={emoji}
                          onClick={() => handleReaction(m.id, emoji)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs cursor-pointer hover:bg-[var(--card-hover)] transition-colors"
                          style={{ background: "var(--card)", border: "1px solid var(--border)", color: "var(--text-muted)" }}
                          title={users.join(", ")}
                        >
                          {emoji} {users.length}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Floating Options tray — hover on desktop, tap on mobile */}
                  <div
                    id={`reaction-tray-${m.id}`}
                    className={[
                      "absolute -top-3.5 right-2 sm:right-4 z-20 transition-all duration-150",
                      isMobile
                        ? (showTray ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none")
                        : "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
                    ].join(" ")}
                  >
                    <div
                      className="flex gap-0.5 px-1 py-1 rounded-xl shadow-lg items-center"
                      style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                    >
                      {/* Toggle Pin button */}
                      <button
                        onClick={(e) => { e.stopPropagation(); handleTogglePin(m.id); }}
                        className="p-1 hover:bg-[var(--card-hover)] rounded transition-colors mr-0.5"
                        title={m.isPinned ? "Unpin message" : "Pin message"}
                      >
                        <Pin className={`h-3 w-3 ${m.isPinned ? "fill-[var(--primary)] text-[var(--primary)]" : "text-[var(--text-muted)] hover:text-[var(--foreground)]"}`} />
                      </button>

                      {/* Reactions Emojis */}
                      {reactionEmojis.map((emoji) => (
                        <button
                          key={emoji}
                          onClick={(e) => { e.stopPropagation(); handleReaction(m.id, emoji); }}
                          className="hover:scale-125 transition-transform text-sm px-0.5"
                        >
                          {emoji}
                        </button>
                      ))}

                      {/* Custom "+" Reaction Trigger */}
                      <div className="relative border-l border-[var(--border)] pl-1 ml-0.5 flex items-center">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveReactionMsgId(activeReactionMsgId === m.id ? null : m.id);
                            setReactionSearch("");
                          }}
                          className="hover:scale-125 transition-transform text-xs px-1 text-[var(--text-muted)] hover:text-[var(--primary)] font-bold"
                          title="React with custom emoji"
                        >
                          +
                        </button>

                        {activeReactionMsgId === m.id && (
                          <>
                            <div className="fixed inset-0 z-30" onClick={(e) => { e.stopPropagation(); setActiveReactionMsgId(null); setReactionSearch(""); }} />
                            <div
                              className="absolute bottom-full mb-2 right-0 rounded-xl p-2.5 shadow-2xl z-45 w-56 flex flex-col gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150"
                              style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                            >
                              <input
                                type="text"
                                placeholder="Search reaction..."
                                value={reactionSearch}
                                onChange={(e) => setReactionSearch(e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                className="w-full px-2 py-1 bg-[var(--background)] border border-[var(--border)] rounded-lg text-xs font-mono text-[var(--foreground)] outline-none focus:border-ok"
                              />
                              <div className="grid grid-cols-6 gap-1.5 max-h-24 overflow-y-auto pr-1">
                                {(reactionSearch.trim()
                                  ? emojiList.filter(item => item.name.toLowerCase().includes(reactionSearch.toLowerCase().trim())).map(item => item.char)
                                  : emojiList.map(item => item.char).slice(0, 18)
                                ).map(emoji => (
                                  <button
                                    key={emoji}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleReaction(m.id, emoji);
                                      setActiveReactionMsgId(null);
                                      setReactionSearch("");
                                    }}
                                    className="hover:scale-125 transition-transform text-base p-0.5"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                </div>
              </div>
            );
          })}
          <div ref={chatEndRef} />
        </div>

        {/* ─── INPUT AREA ─── */}
        <div
          className="flex gap-1.5 sm:gap-2 items-end p-1 sm:p-2 sm:rounded-xl relative shrink-0"
          style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: isMobile ? "0 0 16px 16px" : undefined }}
        >
          {/* Sound Toggle Button */}
          <button
            onClick={toggleMute}
            className="hidden sm:flex p-2 rounded-xl transition-all hover:bg-[var(--card-hover)] shrink-0"
            style={{ color: isMuted ? "#f87171" : "var(--primary)" }}
            title={isMuted ? "Unmute sounds" : "Mute sounds"}
          >
            {isMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>

          {/* Emoji Popover Button */}
          <div className="relative shrink-0">
            <button
              onClick={() => {
                setIsEmojiPickerOpen(!isEmojiPickerOpen);
                setEmojiSearch("");
              }}
              className="p-1.5 sm:p-2 rounded-xl transition-all hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)]"
              title="Add emoji"
            >
              <Smile className="h-5 w-5" />
            </button>
          </div>

          {/* Workspace State Sync Popover Button */}
          <div className="relative shrink-0">
            <button
              onClick={() => {
                setShowStateShareModal(!showStateShareModal);
              }}
              className="p-1.5 sm:p-2 rounded-xl transition-all hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)]"
              title="Share Workspace State"
            >
              <Share2 className="h-5 w-5" />
            </button>

            {showStateShareModal && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowStateShareModal(false)}
                />
                <div
                  className={[
                    "z-40 flex flex-col gap-3 shadow-2xl p-4 w-72 rounded-xl animate-in fade-in slide-in-from-bottom-2 duration-150 font-sans text-xs",
                    isMobile
                      ? "fixed bottom-16 left-4 right-4"
                      : "absolute bottom-full mb-3 left-0"
                  ].join(" ")}
                  style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                >
                  <div className="border-b border-[var(--border)] pb-2">
                    <h4 className="font-bold text-xs tracking-wide uppercase text-[var(--foreground)]">Share Workspace State</h4>
                    <p className="text-xs text-[var(--text-muted)]">Encapsulates configs into encrypted envelope</p>
                  </div>
                  
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs text-[var(--foreground)] font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={shareDialect}
                        onChange={(e) => setShareDialect(e.target.checked)}
                        className="rounded border-[var(--border)] bg-[var(--card)] text-[var(--primary)] focus:ring-0 focus:ring-offset-0 h-3.5 w-3.5"
                      />
                      Custom XML Dialect Config
                    </label>

                    <label className="flex items-center gap-2 text-xs text-[var(--foreground)] font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={shareTasks}
                        onChange={(e) => setShareTasks(e.target.checked)}
                        className="rounded border-[var(--border)] bg-[var(--card)] text-[var(--primary)] focus:ring-0 focus:ring-offset-0 h-3.5 w-3.5"
                      />
                      Kanban Board Task Checklist
                    </label>

                    <label className="flex items-center gap-2 text-xs text-[var(--foreground)] font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={shareWhiteboard}
                        onChange={(e) => setShareWhiteboard(e.target.checked)}
                        className="rounded border-[var(--border)] bg-[var(--card)] text-[var(--primary)] focus:ring-0 focus:ring-offset-0 h-3.5 w-3.5"
                      />
                      Whiteboard/Canvas Sketch Data
                    </label>
                  </div>

                  <button
                    onClick={handleShareState}
                    className="w-full py-2 bg-[var(--primary)] hover:bg-[var(--primary)]/90 text-[var(--background)] font-bold rounded-lg text-xs tracking-wider uppercase transition-colors cursor-pointer"
                  >
                    Send Encrypted State
                  </button>
                </div>
              </>
            )}

            {/* Emoji Picker — Bottom sheet on mobile, Popover on desktop */}
            {isEmojiPickerOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  style={{ background: isMobile ? "rgba(0,0,0,0.5)" : "transparent" }}
                  onClick={() => { setIsEmojiPickerOpen(false); setEmojiSearch(""); }}
                />
                <div
                  className={[
                    "z-40 flex flex-col gap-2.5 shadow-2xl",
                    isMobile
                      ? "fixed bottom-0 left-0 right-0 p-4 pb-6 rounded-t-3xl animate-in slide-in-from-bottom duration-200"
                      : "absolute bottom-full mb-3 left-0 rounded-xl p-3.5 w-64 animate-in fade-in slide-in-from-bottom-2 duration-150"
                  ].join(" ")}
                  style={{ background: "var(--card)", border: "1px solid var(--border)" }}
                >
                  {/* Drag handle on mobile */}
                  {isMobile && (
                    <div className="flex justify-center mb-1">
                      <div className="w-10 h-1 rounded-full bg-[var(--border)]" />
                    </div>
                  )}

                  {/* Category Tabs */}
                  <div className="flex gap-1 border-b border-[var(--border)] pb-1.5 text-xs font-mono shrink-0">
                    {Object.keys(emojiCategories).map(cat => (
                      <button
                        key={cat}
                        onClick={() => setSelectedEmojiTab(cat)}
                        className={`px-2 py-1 sm:px-1.5 sm:py-0.5 rounded transition-colors ${selectedEmojiTab === cat ? 'bg-[var(--card-hover)] text-[var(--primary)] font-bold' : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'}`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Search Bar */}
                  <input
                    type="text"
                    placeholder="Search emoji..."
                    value={emojiSearch}
                    onChange={(e) => setEmojiSearch(e.target.value)}
                    className="w-full px-2 py-1.5 sm:py-1 bg-[var(--background)] border border-[var(--border)] rounded-lg text-xs font-mono text-[var(--foreground)] outline-none focus:border-ok shrink-0"
                  />

                  {/* Emoji Grid */}
                  <div className={`grid gap-1.5 pr-1 overflow-y-auto ${isMobile ? "grid-cols-8 max-h-48" : "grid-cols-6 max-h-32"}`}>
                    {(emojiSearch.trim()
                      ? emojiList.filter(item => item.name.toLowerCase().includes(emojiSearch.toLowerCase().trim())).map(item => item.char)
                      : emojiCategories[selectedEmojiTab]
                    ).map(emoji => (
                      <button
                        key={emoji}
                        onClick={() => { handleInsertEmoji(emoji); setEmojiSearch(""); }}
                        className="hover:scale-110 active:scale-95 transition-transform text-xl sm:text-base p-1 sm:p-0.5 rounded-lg hover:bg-[var(--card-hover)]"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isMobile ? `Message #${roomId}...` : `Encrypted message to channel #${roomId}...`}
            className="flex-1 resize-none py-2 px-3 rounded-xl text-xs font-mono"
            style={{
              background: "var(--background)",
              border: "1px solid var(--border)",
              color: "var(--foreground)",
              outline: "none",
              minHeight: "38px",
              maxHeight: "80px",
            }}
            onFocus={e => e.target.style.borderColor = "var(--primary)"}
            onBlur={e => e.target.style.borderColor = "var(--border)"}
          />
          <button
            onClick={sendMessage}
            className="fx-btn-primary shrink-0"
            style={{ padding: isMobile ? "8px 12px" : undefined }}
          >
            <Send className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Send</span>
          </button>
        </div>

        {/* ─── PINNED MESSAGES DRAWER ─── */}
        {showPinnedDrawer && (
          <Overlay onClose={() => setShowPinnedDrawer(false)} className="bg-black/60 backdrop-blur-sm">
            <aside
              className="fixed inset-y-0 right-0 z-50 w-full sm:w-[350px] sm:max-w-[85vw] p-4 sm:p-5 flex flex-col space-y-4 shadow-2xl"
              style={{ background: "var(--card)", borderLeft: "1px solid var(--border)" }}
            >
              <div className="flex justify-between items-center pb-2 border-b" style={{ borderColor: "var(--border)" }}>
                <span className="font-bold text-xs uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--foreground)" }}>
                  <Pin className="h-4 w-4 fill-[var(--primary)] text-[var(--primary)]" /> Pinned Messages ({pinnedMessages.length})
                </span>
                <button
                  onClick={() => setShowPinnedDrawer(false)}
                  className="p-1.5 rounded-lg hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                {pinnedMessages.length === 0 ? (
                  <div className="text-center py-10 italic text-[var(--text-muted)] text-xs">
                    No pinned messages in this room. Hover over any chat bubble to pin it.
                  </div>
                ) : (
                  pinnedMessages.map((m) => {
                    const decryptedText = decryptedFor(m);
                    const time = new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                    return (
                      <div 
                        key={m.id} 
                        onClick={() => jumpToMessage(m.id)}
                        className="p-3 rounded-xl space-y-2 border text-xs font-mono relative group cursor-pointer hover:border-[var(--primary)] transition-all active:scale-[0.98]"
                        style={{ background: "var(--background)", borderColor: "var(--border)" }}
                        title="Click to scroll to message"
                      >
                        <div className="flex justify-between items-start">
                          <span className="font-bold text-ok text-xs">{m.sender}</span>
                          <span className="text-xs" style={{ color: "var(--text-muted)" }}>{time}</span>
                        </div>
                        {(/^8=FIX\./i.test(decryptedText.trim()) || decryptedText.includes('\x01') || decryptedText.includes('\u0001') || (decryptedText.includes('|') && decryptedText.includes('8=FIX'))) ? (
                          <div className="space-y-1 select-all mt-1">
                            <div className="text-xs font-bold text-indigo-400 uppercase tracking-wider mb-1 font-mono">FIX Message (SOH Visualizer):</div>
                            <SohVisualizer content={decryptedText} />
                          </div>
                        ) : (
                          <p style={{ color: "var(--foreground)" }}>{decryptedText}</p>
                        )}
                        <button
                          onClick={(e) => { e.stopPropagation(); handleTogglePin(m.id); }}
                          className="text-xs text-bad hover:underline flex items-center gap-0.5 mt-1"
                        >
                          Unpin message
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </aside>
          </Overlay>
        )}

        {/* ─── ROOM INFO DRAWER ─── */}
        {showInfoDrawer && (
          <Overlay onClose={() => setShowInfoDrawer(false)} className="bg-black/60 backdrop-blur-sm">
            <aside
              className="fixed inset-y-0 right-0 z-50 w-full sm:w-[360px] sm:max-w-[85vw] p-4 sm:p-5 flex flex-col space-y-5 shadow-2xl overflow-y-auto"
              style={{ background: "var(--card)", borderLeft: "1px solid var(--border)" }}
            >
              {/* Drawer Header */}
              <div className="flex justify-between items-center pb-2 border-b" style={{ borderColor: "var(--border)" }}>
                <span className="font-bold text-xs uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--foreground)" }}>
                  <Info className="h-4 w-4 text-[var(--primary)]" /> Room Configurations
                </span>
                <button
                  onClick={() => setShowInfoDrawer(false)}
                  className="p-1.5 rounded-lg hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Pinned Messages shortcut button */}
              {pinnedMessages.length > 0 && (
                <button 
                  onClick={() => {
                    setShowInfoDrawer(false);
                    setShowPinnedDrawer(true);
                  }}
                  className="w-full flex items-center justify-between text-xs font-mono font-bold px-3 py-2.5 rounded-xl transition-all active:scale-[0.98]"
                  style={{ background: "var(--primary-faint)", border: "1px solid var(--primary-border)", color: "var(--primary)" }}
                >
                  <span className="flex items-center gap-1.5"><Pin className="h-3.5 w-3.5 fill-[var(--primary)]" /> Pinned Messages ({pinnedMessages.length})</span>
                  <span className="text-xs">View all →</span>
                </button>
              )}

              {/* Credentials / Setup config */}
              <div className="space-y-4">
                <p className="text-xs uppercase font-bold tracking-wider font-mono text-[var(--text-muted)]">
                  Secure Credentials
                </p>
                
                <div className="space-y-1">
                  <label className="fx-section-label">Username</label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => handleUsernameChange(e.target.value)}
                    className="w-full fx-input py-1.5 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="fx-section-label">Secret Decryption Key</label>
                  <div className="relative">
                    <input
                      type={showSecretKey ? "text" : "password"}
                      value={secretKey}
                      onChange={(e) => handleSecretKeyChange(e.target.value)}
                      className="w-full fx-input py-1.5 pr-9 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecretKey(!showSecretKey)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors"
                    >
                      {showSecretKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="fx-section-label">Active Room Identifier</label>
                  <input
                    type="text"
                    value={roomId}
                    disabled
                    className="w-full fx-input py-1.5 text-xs font-mono opacity-50 cursor-not-allowed bg-[var(--background)]"
                  />
                </div>

              </div>

              <div style={{ borderTop: "1px solid var(--border)" }} />

              {/* Sound effect profiles */}
              <div className="space-y-3">
                <p className="text-xs uppercase font-bold tracking-wider font-mono text-[var(--text-muted)]">
                  Audio Notification Preferences
                </p>
                <div className="flex gap-2">
                  <select
                    value={soundType}
                    onChange={(e) => handleSoundTypeChange(e.target.value)}
                    className="flex-1 text-xs font-mono bg-[var(--background)] border rounded px-2.5 py-1.5"
                    style={{ borderColor: "var(--border)", color: "var(--foreground)" }}
                    title="Select sound effect profile"
                  >
                    <option value="chime">Chime Effect</option>
                    <option value="bubble">Bubble Effect</option>
                    <option value="retro">8-Bit Effect</option>
                  </select>

                  <button
                    onClick={toggleMute}
                    className="px-3 rounded-lg border transition-colors hover:bg-[var(--card-hover)] flex items-center justify-center shrink-0"
                    style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                    title={isMuted ? "Unmute sounds" : "Mute sounds"}
                  >
                    {isMuted ? <VolumeX className="h-4 w-4 text-bad" /> : <Volume2 className="h-4 w-4 text-[var(--primary)]" />}
                  </button>
                </div>
              </div>

              <div style={{ borderTop: "1px solid var(--border)" }} />

              {/* Access timeline logs */}
              <div className="space-y-2 flex-1 flex flex-col min-h-0">
                <p className="text-xs uppercase font-bold tracking-wider font-mono text-[var(--text-muted)] flex items-center gap-1 shrink-0">
                  <Terminal className="h-3.5 w-3.5" /> Access Timeline
                </p>
                <div 
                  className="flex-1 overflow-y-auto p-3 rounded-xl font-mono text-xs leading-relaxed space-y-1.5 min-h-[140px]"
                  style={{ background: "var(--background)", border: "1px solid var(--border)" }}
                >
                  {analytics.history.length === 0 ? (
                    <span className="text-[var(--text-muted)] block text-center mt-6 italic">No timeline logs</span>
                  ) : (
                    analytics.history.map((h, idx) => {
                      const t = new Date(h.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
                      const isJoin = h.type === "join";
                      return (
                        <div key={idx} className={isJoin ? "text-ok/90" : "text-[var(--text-muted)]"}>
                          [{t}] <span className="font-semibold">{h.username}</span> {isJoin ? "joined" : "departed"} 
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </aside>
          </Overlay>
        )}
      </section>
    </div>
  );
}
