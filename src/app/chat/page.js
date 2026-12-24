"use client";

import { validatePassphrase } from "@/lib/chatCrypto";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Shield, Key, Eye, EyeOff } from "lucide-react";

export default function ChatLobbyPage() {
  const router = useRouter();
  const [roomId, setRoomId] = useState("conformance-desk");
  const [secretKey, setSecretKey] = useState("");
  const [username, setUsername] = useState("");
  const [showSecretKey, setShowSecretKey] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  const [activeRooms, setActiveRooms] = useState([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedRoom = localStorage.getItem("fixify-chat-roomId") || "conformance-desk";
    // The old shared default key is never reused: every room needs a key the user chose.
    const rawKey = localStorage.getItem("fixify-chat-secretKey") || "";
    const savedKey = rawKey === "fix-sec-key-101" ? "" : rawKey;
    const savedUser = localStorage.getItem("fixify-chat-username");
    const savedIsJoined = localStorage.getItem("fixify-chat-isJoined") === "true";

    setRoomId(savedRoom);
    setSecretKey(savedKey);
    if (savedUser) setUsername(savedUser);

    if (savedIsJoined && savedRoom && savedUser) {
      router.push(`/chat/${savedRoom}`);
    } else {
      setIsLoaded(true);
      fetch("/chat/api/messages")
        .then(res => res.json())
        .then(data => {
          if (data.rooms) setActiveRooms(data.rooms);
        })
        .catch(err => console.error("Lobby room fetch fail:", err));
    }
  }, [router]);

  const joinChatRoom = () => {
    if (!username.trim() || !roomId.trim() || !secretKey.trim()) return;
    const room = roomId.trim().toLowerCase();
    
    if (typeof window !== "undefined") {
      localStorage.setItem("fixify-chat-roomId", room);
      localStorage.setItem("fixify-chat-secretKey", secretKey.trim());
      localStorage.setItem("fixify-chat-username", username.trim());
      localStorage.setItem("fixify-chat-isJoined", "true");
    }

    router.push(`/chat/${room}`);
  };

  const handleSecretKeyChange = (val) => {
    setSecretKey(val);
    if (typeof window !== "undefined") localStorage.setItem("fixify-chat-secretKey", val);
  };

  const handleUsernameChange = (val) => {
    setUsername(val);
    if (typeof window !== "undefined") localStorage.setItem("fixify-chat-username", val);
  };

  const resetForm = () => {
    setUsername("");
    setRoomId("conformance-desk");
    setSecretKey("");
    if (typeof window !== "undefined") {
      localStorage.removeItem("fixify-chat-username");
      localStorage.removeItem("fixify-chat-secretKey");
      localStorage.setItem("fixify-chat-roomId", "conformance-desk");
      localStorage.setItem("fixify-chat-isJoined", "false");
    }
  };

  if (!isLoaded) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-[var(--text-muted)] font-mono text-xs">
        Verifying secure chat session...
      </div>
    );
  }

  return (
    <div className="space-y-6">

      {/* Center Card */}
      <div className="flex items-center justify-center min-h-[50vh] p-4">
        <div
          className="w-full max-w-md p-6 rounded-xl space-y-6 shadow-2xl"
          style={{ background: "var(--card)", border: "1px solid var(--border)" }}
        >
          <div className="text-center space-y-2">
            <div
              className="mx-auto h-12 w-12 rounded-xl flex items-center justify-center"
              style={{ background: "var(--primary-faint)", border: "1px solid var(--primary-border)" }}
            >
              <Shield className="h-6 w-6" style={{ color: "var(--primary)" }} />
            </div>
            <h2 className="text-lg font-bold tracking-tight" style={{ color: "var(--foreground)", fontFamily: "var(--font-mono)" }}>
              E2EE Encrypted Chat Lobby
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Establish a secure E2EE connection using a custom secret key.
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
              <label className="fx-section-label">Room Identifier</label>
              <input
                type="text"
                value={roomId}
                onChange={(e) => {
                  const val = e.target.value;
                  setRoomId(val);
                  if (typeof window !== "undefined") localStorage.setItem("fixify-chat-roomId", val.trim().toLowerCase());
                }}
                placeholder="e.g. general"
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

            <div className="flex gap-2">
              <button
                onClick={joinChatRoom}
                className="flex-1 fx-btn-primary justify-center font-bold"
                disabled={!username.trim() || !roomId.trim() || !!validatePassphrase(secretKey)}
                title={validatePassphrase(secretKey) || undefined}
              >
                Join Secured Room
              </button>
              <button
                onClick={resetForm}
                className="fx-btn-secondary hover:text-bad cursor-pointer"
                title="Clear entered credentials and reset"
              >
                Reset
              </button>
            </div>

            {activeRooms.length > 0 && (
              <div className="space-y-2.5 pt-4 border-t border-[var(--border)]">
                <p className="text-xs uppercase font-bold tracking-wider font-mono text-[var(--text-muted)]">
                  Or join an active channel
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeRooms.map(room => (
                    <button
                      key={room}
                      onClick={() => {
                        setRoomId(room);
                        const fallbackUser = localStorage.getItem("fixify-chat-username") || "Jammie";
                        const fallbackKey = localStorage.getItem("fixify-chat-secretKey") || "";
                        
                        const finalUser = username.trim() ? username.trim() : fallbackUser;
                        const finalKey = secretKey.trim() ? secretKey.trim() : fallbackKey;

                        if (typeof window !== "undefined") {
                          localStorage.setItem("fixify-chat-roomId", room);
                          localStorage.setItem("fixify-chat-username", finalUser);
                          localStorage.setItem("fixify-chat-secretKey", finalKey);
                          localStorage.setItem("fixify-chat-isJoined", "true");
                        }
                        router.push(`/chat/${room}`);
                      }}
                      className="text-xs font-mono px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--text-muted)] hover:text-[var(--primary)] hover:border-[var(--primary-border)] transition-all cursor-pointer"
                      title={`Instant connect to channel #${room}`}
                    >
                      # {room}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
