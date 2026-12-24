'use client';

import { useEffect, useState } from 'react';

const MAX_CHARS = 1_000_000; // localStorage holds about 5 million for the whole app

/** useState that is remembered in localStorage as text. Reads after mount, so server and client HTML agree. */
export function useStoredState(key, initial, { parse = (text) => text, format = String } = {}) {
  const [value, setValue] = useState(initial);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(key);
    if (saved) {
      try {
        setValue(parse(saved));
      } catch (e) {
        console.warn(`Ignored unreadable saved value for ${key}`, e);
      }
    }
    setLoaded(true);
    // Read once per key; `parse` is usually an inline function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!loaded) return;
    const text = format(value);
    if (text.length > MAX_CHARS) localStorage.removeItem(key);
    else localStorage.setItem(key, text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, value, loaded]);

  return [value, setValue];
}
