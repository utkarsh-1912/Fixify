'use client';

import { useEffect } from 'react';
import { fullLogStore } from './fullLogStore';

const keyOf = (tool) => `tool:${tool}`;

/** The log a tool had open before the page was left or reloaded: { text, name }, or null. Any size. */
export async function loadRemembered(tool, store = fullLogStore) {
  try {
    const saved = await store.get(keyOf(tool));
    return typeof saved?.text === 'string' && saved.text.trim() ? { text: saved.text, name: String(saved.name || 'Loaded log') } : null;
  } catch {
    return null; // private windows may have no database; the tool then simply starts empty
  }
}

/** Keeps that copy up to date. `ready` is false until the tool has looked for an earlier one. */
export function useRememberLog(tool, log, ready) {
  const text = log?.text;
  const name = log?.name;
  useEffect(() => {
    if (!ready) return;
    (text ? fullLogStore.put(keyOf(tool), { text, name }) : fullLogStore.delete(keyOf(tool))).catch(() => {});
  }, [tool, text, name, ready]);
}
