'use client';

import { useEffect, useState } from 'react';

const KEY = 'fixify-closed-sections';
const read = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
};

/** Whether a section is folded away: [closed, toggle]. Remembered in this browser per page and title. */
export default function useClosed(title, enabled) {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (enabled) setClosed(Boolean(read()[`${window.location.pathname} ${title}`]));
  }, [title, enabled]);
  const toggle = () => {
    const { [`${window.location.pathname} ${title}`]: _, ...rest } = read();
    localStorage.setItem(KEY, JSON.stringify(closed ? rest : { ...rest, [`${window.location.pathname} ${title}`]: true }));
    setClosed(!closed);
  };
  return [enabled && closed, toggle];
}
