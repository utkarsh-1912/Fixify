'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Loader from '@/components/Loader';
import JoinForm from './JoinForm';

export default function ChatLobbyPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [rooms, setRooms] = useState([]);

  useEffect(() => {
    const room = localStorage.getItem('fixify-chat-roomId');
    if (localStorage.getItem('fixify-chat-isJoined') === 'true' && room && localStorage.getItem('fixify-chat-username')) {
      router.replace(`/chat/${encodeURIComponent(room)}`);
      return;
    }
    setReady(true);
    fetch('/chat/api/messages').then((res) => res.json()).then((data) => setRooms(data.rooms || [])).catch(() => {}); // the list is only a shortcut
  }, [router]);

  if (!ready) return <div className="flex min-h-[50vh] items-center justify-center"><Loader className="h-12 w-12" /></div>;
  return <JoinForm rooms={rooms} onJoin={({ room }) => router.push(`/chat/${encodeURIComponent(room)}`)} />;
}
