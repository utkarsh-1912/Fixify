'use client';

import { useState } from 'react';
import Dialog from '@/components/Dialog';
import SearchBox from '@/components/SearchBox';
import Tabs from '@/components/Tabs';
import { EMOJI, EMOJI_BY_KIND } from '@/lib/emoji';

export default function EmojiPicker({ title, onPick, onClose }) {
  const kinds = Object.keys(EMOJI_BY_KIND);
  const [kind, setKind] = useState(kinds[0]);
  const [query, setQuery] = useState('');
  const word = query.trim().toLowerCase();
  const shown = word ? EMOJI.filter((e) => e.name.toLowerCase().includes(word)) : EMOJI.filter((e) => EMOJI_BY_KIND[kind].includes(e.char));
  return (
    <Dialog title={title} size="sm" onClose={onClose}>
      <SearchBox label="Find an emoji" placeholder="Find an emoji" value={query} onChange={setQuery} className="w-full" />
      {!word && <Tabs label="Kind" value={kind} onChange={setKind} options={kinds.map((id) => ({ id, label: id }))} />}
      <div className="grid grid-cols-6 gap-1">{shown.map((e) => <button key={e.char} type="button" title={e.name.split(' ')[0]} aria-label={e.name.split(' ')[0]} onClick={() => onPick(e.char)} className="cursor-pointer rounded-lg py-1.5 text-xl hover:bg-[var(--card-hover)]">{e.char}</button>)}</div>
      {shown.length === 0 && <p className="text-[var(--text-muted)]">Nothing found.</p>}
    </Dialog>
  );
}
