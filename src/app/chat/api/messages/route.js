import { NextResponse } from "next/server";
import { rateLimit, readJson } from "@/lib/serverGuards";
import { logError } from "@/lib/serverLog";
import { forgetSharedRoom, listSharedRooms, touchSharedRoom, updateSharedRoom, usesSharedRooms } from "@/lib/sharedRooms";

// Null-prototype maps: a roomId such as "__proto__" or "constructor" must be just another key.
if (!global.chatMessagesDb) {
  global.chatMessagesDb = Object.create(null);
}

if (!global.chatAnalyticsDb) {
  global.chatAnalyticsDb = Object.create(null);
}

// roomId -> userId of the first participant. Never sent to clients; it acts as the room's admin capability.
if (!global.chatRoomOwners) {
  global.chatRoomOwners = Object.create(null);
}
const memoryDb = () => ({ messages: global.chatMessagesDb, analytics: global.chatAnalyticsDb, owners: global.chatRoomOwners });
const ROOM_TTL_MS = 24 * 60 * 60 * 1000; // shared storage only: an unused room is forgotten after a day

/** Runs `work(db)` on the room, wherever rooms are kept. `work` may run again if another request saved first. */
async function withRoom(roomId, work) {
  if (!usesSharedRooms()) return work(memoryDb());
  const { result, exists } = await updateSharedRoom(`chat:${roomId}`, ROOM_TTL_MS, (state) => {
    const db = {};
    for (const part of ["messages", "analytics", "owners"]) {
      db[part] = Object.create(null);
      if (state?.[part]) db[part][roomId] = state[part];
    }
    const result = work(db);
    const next = { messages: db.messages[roomId], analytics: db.analytics[roomId], owners: db.owners[roomId] };
    const exists = Object.values(next).some(Boolean);
    return { state: exists ? next : null, result: { result, exists } };
  });
  await (exists ? touchSharedRoom("chat", roomId) : forgetSharedRoom("chat", roomId));
  return result;
}

const activeRooms = async () =>
  usesSharedRooms()
    ? listSharedRooms("chat", ROOM_TTL_MS)
    : [...new Set([...Object.keys(global.chatMessagesDb), ...Object.keys(global.chatAnalyticsDb)])];

const claimRoom = (db, roomId, userId) => {
  if (userId && typeof userId === "string" && userId.length <= 64 && !db.owners[roomId]) {
    db.owners[roomId] = userId;
  }
};
const isOwner = (db, roomId, userId) => !!userId && db.owners[roomId] === userId;

const failed = (err) => {
  if (!err.status || err.status >= 500) logError("chat", err);
  return NextResponse.json({ error: err.status ? err.message : "Internal server error" }, { status: err.status || 500 });
};

const ROOM_ID_RE = /^[^\u0000-\u001f]{1,64}$/; // any printable name; null-prototype maps make "__proto__" safe
const MAX_ROOMS = 200;
const MAX_MESSAGE_CHARS = 64 * 1024;
const MAX_BODY_BYTES = 256 * 1024;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const limited = rateLimit(request, "chat-get", { limit: 240 });
  if (limited) return limited;
  const roomId = searchParams.get("roomId");
  const userId = searchParams.get("userId");
  const username = searchParams.get("username");
  if (roomId && !ROOM_ID_RE.test(roomId)) return NextResponse.json({ error: "Invalid roomId" }, { status: 400 });
  if ((userId && userId.length > 64) || (username && username.length > 64)) {
    return NextResponse.json({ error: "userId / username too long" }, { status: 400 });
  }

  try {
    const rooms = await activeRooms();
    if (!roomId) return NextResponse.json({ rooms });
    return NextResponse.json({ ...(await withRoom(roomId, (db) => readRoom(db, roomId, userId, username))), rooms });
  } catch (err) {
    return failed(err);
  }
}

function readRoom(db, roomId, userId, username) {
  // Initialize analytics database for this room if not present
  if (!db.analytics[roomId]) {
    db.analytics[roomId] = {
      presentUsers: {},
      leftUsers: {},
      joinHistory: []
    };
  }

  const roomAnalytics = db.analytics[roomId];
  const now = Date.now();

  // Update presence if user parameters are provided
  if (userId && username) {
    claimRoom(db, roomId, userId);
    const wasPresent = !!roomAnalytics.presentUsers[userId];
    
    // Remove from leftUsers if they re-joined
    if (roomAnalytics.leftUsers[userId]) {
      delete roomAnalytics.leftUsers[userId];
    }

    // Update presence
    roomAnalytics.presentUsers[userId] = {
      username,
      lastSeen: now
    };

    // If they were not present, record a join event in history
    if (!wasPresent) {
      roomAnalytics.joinHistory.push({
        username,
        type: "join",
        timestamp: new Date().toISOString()
      });
      // Cap history
      if (roomAnalytics.joinHistory.length > 55) {
        roomAnalytics.joinHistory.shift();
      }
    }
  }

  // Scan for expired users (inactive for more than 45 seconds)
  Object.keys(roomAnalytics.presentUsers).forEach(uid => {
    const u = roomAnalytics.presentUsers[uid];
    if (now - u.lastSeen > 45000) {
      roomAnalytics.leftUsers[uid] = {
        username: u.username,
        leftAt: now
      };
      
      roomAnalytics.joinHistory.push({
        username: u.username,
        type: "leave",
        timestamp: new Date().toISOString()
      });
      
      delete roomAnalytics.presentUsers[uid];
    }
  });

  const messages = db.messages[roomId] || [];
  
  // Format lists for client response
  const present = Object.values(roomAnalytics.presentUsers).map(u => ({ username: u.username }));
  const left = Object.values(roomAnalytics.leftUsers).map(u => ({ username: u.username }));
  const history = roomAnalytics.joinHistory;

  return { messages, analytics: { present, left, history } };
}

export async function POST(request) {
  try {
    const limited = rateLimit(request, "chat-post", { limit: 120 });
    if (limited) return limited;
    const body = await readJson(request, MAX_BODY_BYTES);
    const { action, roomId } = body;
    if (!roomId) {
      return NextResponse.json({ error: "Missing roomId" }, { status: 400 });
    }
    if (!ROOM_ID_RE.test(String(roomId))) {
      return NextResponse.json({ error: "Invalid roomId" }, { status: 400 });
    }
    if (usesSharedRooms()) {
      const rooms = await activeRooms();
      if (rooms.length >= MAX_ROOMS && !rooms.includes(String(roomId))) return tooManyRooms();
    } else if (!global.chatMessagesDb[roomId] && Object.keys(global.chatMessagesDb).length >= MAX_ROOMS) {
      return tooManyRooms();
    }
    return await withRoom(roomId, (db) => changeRoom(db, roomId, action, body));
  } catch (err) {
    return failed(err);
  }
}

const tooManyRooms = () => NextResponse.json({ error: "Too many active rooms" }, { status: 503 });

function changeRoom(db, roomId, action, body) {
  if (!db.messages[roomId]) {
    db.messages[roomId] = [];
  }

  if (action === "send") {
    const { message } = body;
    if (!message || typeof message !== "object" || typeof message.id !== "string") {
      return NextResponse.json({ error: "Missing or malformed message" }, { status: 400 });
    }
    if (JSON.stringify(message).length > MAX_MESSAGE_CHARS) {
      return NextResponse.json({ error: "Message too large" }, { status: 413 });
    }
    claimRoom(db, roomId, message.senderId);
    
    // Prevent duplicates by checking id
    if (!db.messages[roomId].some(m => m.id === message.id)) {
      db.messages[roomId].push(message);
      if (db.messages[roomId].length > 100) {
        db.messages[roomId].shift();
      }
    }
    return NextResponse.json({ success: true });
  } else if (action === "react") {
    const { msgId, emoji, username } = body;
    if (!msgId || !emoji || !username) {
      return NextResponse.json({ error: "Missing reaction details" }, { status: 400 });
    }
    const messages = db.messages[roomId];
    const message = messages.find(m => m.id === msgId);
    if (message) {
      if (!message.reactions) {
        message.reactions = {};
      }
      if (!message.reactions[emoji]) {
        message.reactions[emoji] = [];
      }
      const userIndex = message.reactions[emoji].indexOf(username);
      if (userIndex > -1) {
        message.reactions[emoji].splice(userIndex, 1);
        if (message.reactions[emoji].length === 0) {
          delete message.reactions[emoji];
        }
      } else {
        message.reactions[emoji].push(username);
      }
    }
    return NextResponse.json({ success: true });
  } else if (action === "clear") {
    if (!isOwner(db, roomId, body.userId)) {
      return NextResponse.json({ error: "Only the room creator can clear this room" }, { status: 403 });
    }
    db.messages[roomId] = [];
    return NextResponse.json({ success: true });
  } else if (action === "pin") {
    const { msgId } = body;
    if (!msgId) {
      return NextResponse.json({ error: "Missing msgId" }, { status: 400 });
    }
    const messages = db.messages[roomId] || [];
    const message = messages.find(m => m.id === msgId);
    if (message) {
      message.isPinned = !message.isPinned;
    }
    return NextResponse.json({ success: true });
  } else if (action === "leave") {
    const { userId, username } = body;
    if (userId && db.analytics[roomId]) {
      const u = db.analytics[roomId].presentUsers[userId];
      if (u) {
        db.analytics[roomId].leftUsers[userId] = {
          username: u.username,
              leftAt: Date.now()
        };
        db.analytics[roomId].joinHistory.push({
          username: u.username,
          type: "leave",
              timestamp: new Date().toISOString()
        });
        delete db.analytics[roomId].presentUsers[userId];
      }
    }
    return NextResponse.json({ success: true });
  } else if (action === "delete_room") {
    if (!isOwner(db, roomId, body.userId)) {
      return NextResponse.json({ error: "Only the room creator can delete this room" }, { status: 403 });
    }
    delete db.messages[roomId];
    delete db.analytics[roomId];
    delete db.owners[roomId];
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
