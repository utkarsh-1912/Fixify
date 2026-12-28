'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CopyPlus, PenTool, Scan, SquarePen, Trash2 } from 'lucide-react';
import Workspace from '@/components/Workspace';
import { ARROWS, INK, LABEL_FONT, LINE, SHAPES, bounds, boundsOf, boxesMeet, copies, endPoint, markOf, move, newId, pick, readScene, resize, touches, writeScene } from '@/lib/board';
import { PLAIN_TEXT } from '@/lib/plainText';
import { useStoredState } from '@/lib/useStoredState';
import Toolbar from './Toolbar';
import { cutPicture, drawItem, measure, readLook, toPicture } from './render';

// The objects are saved in SCENE. PICTURE holds the same drawing as a PNG: Team Chat shares that one, and may replace it.
const SCENE = 'fixify-whiteboard-scene';
const PICTURE = 'fixify-whiteboard-data';
const TOOLS = ['select', 'pen', 'shape', 'arrow', 'text', 'eraser'];
const KEYS = { v: 'select', p: 'pen', s: 'shape', a: 'arrow', t: 'text', e: 'eraser' };
const FONT = 5; // text pixels for each step of Size
const START = { x: 0, y: 0, zoom: 1 };
const CORNERS = [['nw', 0, 0], ['ne', 1, 0], ['sw', 0, 1], ['se', 1, 1]];
const PAD = 6; // between an object and the frame around it

const between = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
const oneOf = (list, fallback) => ({ parse: (text) => (list.includes(text) ? text : fallback) });
const typing = (el) => el.closest?.('textarea, select, input:not([type=range]):not([type=color])');

export default function WhiteboardPage() {
  const [doc, setDoc] = useState({ past: [], items: [], future: [] });
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState(null); // the objects while something is dragged
  const [selected, setSelected] = useState([]);
  const [band, setBand] = useState(null); // the box drawn to select several objects
  const [editing, setEditing] = useState(null); // { id, label, x, y, w, h, font, color, value }
  const [view, setView] = useState(START);
  const [area, setArea] = useState({ w: 0, h: 0 });
  const [fullscreen, setFullscreen] = useState(false);
  const [tooLarge, setTooLarge] = useState(false);
  const [look, setLook] = useState({ ink: '#18181b', family: 'sans-serif' });
  const [, redraw] = useState(0);

  const [tool, setTool] = useStoredState('fixify-draw-tool', 'select', oneOf(TOOLS, 'select'));
  const [shape, setShape] = useStoredState('fixify-draw-shape', 'rect', oneOf(SHAPES, 'rect'));
  const [arrow, setArrow] = useStoredState('fixify-draw-arrow', 'straight', oneOf(ARROWS, 'straight'));
  const [dash, setDash] = useStoredState('fixify-draw-dash', false, { parse: (t) => t === 'true' });
  const [grid, setGrid] = useStoredState('fixify-draw-grid', true, { parse: (t) => t === 'true' });
  // Older versions saved the theme's near-black or near-white as a fixed colour.
  const [color, setColor] = useStoredState('fixify-draw-color', INK, { parse: (t) => (/^#(18181b|09090b|fafafa|ffffff|000000)$/i.test(t) || !/^#[0-9a-f]{6}$/i.test(t) ? INK : t.toLowerCase()) });
  const [size, setSize] = useStoredState('fixify-draw-width', 3, { parse: (t) => Math.min(24, Math.max(1, Number(t) || 3)) });

  const board = useRef(null);
  const canvas = useRef(null);
  const text = useRef(null);
  const drag = useRef(null);
  const touchesNow = useRef(new Map());
  const space = useRef(false);
  const clip = useRef([]);
  const lastKey = useRef('');
  const unsaved = useRef(null);

  const { items } = doc;
  const shown = draft ?? items;
  const chosen = shown.filter((item) => selected.includes(item.id));
  const frame = boundsOf(chosen);

  // --- changes and undo

  /** A new state of the drawing. Changes in a row with the same `key` are undone together. */
  const commit = (next, key = '') => {
    const together = key && key === lastKey.current;
    lastKey.current = key;
    unsaved.current = next;
    setDoc((d) => ({ past: together ? d.past : [...d.past, d.items].slice(-100), items: next, future: [] }));
  };
  const step = (from, to) => {
    if (drag.current || !doc[from].length) return;
    const next = doc[from].at(-1);
    lastKey.current = '';
    unsaved.current = next;
    setDoc({ ...doc, [from]: doc[from].slice(0, -1), [to]: [...doc[to], doc.items], items: next });
  };
  const undo = () => step('past', 'future');
  const redo = () => step('future', 'past');
  const add = (item) => { commit([...items, item]); setSelected([item.id]); setTool('select'); };
  const replace = (change, key) => commit(items.map((item) => (selected.includes(item.id) ? change(item) : item)), key);
  const removeChosen = () => { if (chosen.length) { commit(items.filter((item) => !selected.includes(item.id))); setSelected([]); } };
  const paste = (list) => {
    if (!list.length) return;
    const fresh = copies(list);
    commit([...items, ...fresh]);
    setSelected(fresh.map((item) => item.id));
    setTool('select');
  };

  // --- loading and saving

  useEffect(() => {
    let live = true;
    const picture = localStorage.getItem(PICTURE);
    const scene = readScene(localStorage.getItem(SCENE));
    const done = (list, past = []) => { if (live) { setDoc({ past, items: list, future: [] }); setLoaded(true); } };
    if (!picture || (scene && scene.picture === markOf(picture))) done(scene?.items || []);
    // A drawing from an older version, or one taken over from a chat: it becomes one picture on the board.
    else cutPicture(picture).then((cut) => done(cut ? [{ id: newId(), type: 'image', color: INK, size: 1, dash: false, ...cut }] : [], scene?.items.length ? [scene.items] : []));
    return () => { live = false; };
  }, []);

  const save = useCallback(() => {
    const list = unsaved.current;
    if (!list) return;
    const picture = list.length ? toPicture(list, readLook()) : '';
    if (picture === null) return; // tried again once its pictures are there
    unsaved.current = null;
    if (picture) localStorage.setItem(PICTURE, picture); else localStorage.removeItem(PICTURE);
    const scene = writeScene(list, localStorage.getItem(PICTURE)); // the picture may not have fitted
    localStorage.setItem(SCENE, scene);
    setTooLarge(localStorage.getItem(SCENE) !== scene);
  }, []);
  useEffect(() => {
    const timer = setTimeout(save, 400);
    return () => clearTimeout(timer);
  });
  useEffect(() => {
    window.addEventListener('pagehide', save);
    return () => { window.removeEventListener('pagehide', save); save(); };
  }, [save]);

  // --- the canvas

  useEffect(() => {
    const read = () => setLook(readLook());
    read();
    document.fonts?.ready.then(read);
    const theme = new MutationObserver(read);
    theme.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const fit = new ResizeObserver(([entry]) => setArea({ w: Math.floor(entry.contentRect.width), h: Math.floor(entry.contentRect.height) }));
    fit.observe(board.current);
    // A wheel moves the board, with Ctrl it zooms. React's own wheel events cannot stop the page from scrolling.
    const el = board.current;
    const wheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const [px, py] = [e.clientX - rect.left, e.clientY - rect.top];
      setView((v) => {
        if (!e.ctrlKey && !e.metaKey) return { ...v, x: v.x + e.deltaX / v.zoom, y: v.y + e.deltaY / v.zoom };
        const zoom = Math.min(4, Math.max(0.2, v.zoom * Math.exp(-e.deltaY / 400)));
        return { zoom, x: v.x + px / v.zoom - px / zoom, y: v.y + py / v.zoom - py / zoom };
      });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => { theme.disconnect(); fit.disconnect(); el.removeEventListener('wheel', wheel); };
  }, []);

  useLayoutEffect(() => {
    const el = canvas.current;
    const sharp = window.devicePixelRatio || 1;
    const [w, h] = [Math.max(1, Math.round(area.w * sharp)), Math.max(1, Math.round(area.h * sharp))];
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    const ctx = el.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const zoom = view.zoom * sharp;
    ctx.setTransform(zoom, 0, 0, zoom, -view.x * zoom, -view.y * zoom);
    shown.forEach((item) => drawItem(ctx, item, look, { editing: editing?.id, onLoad: () => redraw((n) => n + 1) }));
  });

  const screen = useCallback((x, y) => [(x - view.x) * view.zoom, (y - view.y) * view.zoom], [view]);
  const at = (e) => {
    const rect = board.current.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / view.zoom + view.x, y: (e.clientY - rect.top) / view.zoom + view.y };
  };

  // --- text

  const edit = (item) => {
    const base = { id: item.id, color: item.color, value: item.text };
    setSelected([]);
    setEditing(item.type === 'shape' ? { ...base, label: true, x: item.x, y: item.y, w: item.w, h: item.h, font: LABEL_FONT } : { ...base, x: item.x, y: item.y, font: item.font });
  };
  const write = (p) => { setSelected([]); setEditing({ id: null, x: p.x, y: p.y - (size * FONT * LINE) / 2, font: size * FONT, color, value: '' }); };
  const finishText = (raw) => {
    if (!editing) return;
    const value = raw.replace(/\s+$/, '');
    const old = items.find((item) => item.id === editing.id);
    setEditing(null);
    if (!old) {
      if (value) add({ id: newId(), type: 'text', color: editing.color, size, dash: false, x: editing.x, y: editing.y, font: editing.font, text: value, ...measure(value, editing.font, look) });
      return;
    }
    if (value !== old.text) {
      if (!value && old.type === 'text') { commit(items.filter((item) => item !== old)); return; }
      commit(items.map((item) => (item === old ? { ...old, text: value, ...(old.type === 'text' && measure(value, old.font, look)) } : item)));
    }
    setSelected([old.id]);
    setTool('select');
  };
  useEffect(() => { const el = text.current; if (el) { el.focus(); el.select(); } }, [editing]);

  // --- the pointer

  const handleOf = (p, reach) => {
    if (!frame) return null;
    const near = (x, y) => Math.abs(p.x - x) <= reach && Math.abs(p.y - y) <= reach;
    if (chosen.length === 1 && chosen[0].type === 'arrow') {
      const [a] = chosen;
      return near(a.x2, a.y2) ? { end: 2 } : near(a.x1, a.y1) ? { end: 1 } : null;
    }
    const pad = PAD / view.zoom;
    const corner = CORNERS.find(([, cx, cy]) => near(frame.x + cx * frame.w + (cx ? pad : -pad), frame.y + cy * frame.h + (cy ? pad : -pad)));
    return corner ? { corner } : null;
  };

  const erase = (now, p) => {
    const steps = Math.max(1, Math.ceil((Math.hypot(p.x - now.last.x, p.y - now.last.y) * view.zoom) / 4));
    for (let i = 0; i <= steps; i++) {
      const q = { x: now.last.x + ((p.x - now.last.x) * i) / steps, y: now.last.y + ((p.y - now.last.y) * i) / steps };
      now.result = now.result.filter((item) => item.type === 'image' || !touches(item, q, 8 / view.zoom));
    }
    now.last = p;
    setDraft(now.result);
  };

  const onPointerDown = (e) => {
    const finger = e.pointerType === 'touch';
    if (finger) {
      touchesNow.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchesNow.current.size === 2) { // two fingers move and zoom the board; what one of them began is dropped
        const [a, b] = [...touchesNow.current.values()];
        drag.current = { mode: 'pinch', view, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, gap: Math.hypot(a.x - b.x, a.y - b.y) };
        setDraft(null);
        setBand(null);
        return;
      }
    }
    if (!loaded || drag.current) return;
    if (editing) { text.current?.blur(); return; }
    if (e.button !== 0 && e.button !== 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = at(e);
    const now = { from: p, last: p, pointer: e.pointerId, x: e.clientX, y: e.clientY, base: items, moved: false };
    const start = (mode, more) => { drag.current = { ...now, mode, ...more }; };
    if (e.button === 1 || space.current) { start('pan', { view }); return; }
    if (tool === 'pen') {
      const item = { id: newId(), type: 'pen', color, size, dash: false, points: [[p.x, p.y]] };
      start('draw', { item });
      setDraft([...items, item]);
    } else if (tool === 'eraser') {
      start('erase', { result: items });
      erase(drag.current, p);
    } else if (tool === 'select') {
      const handle = handleOf(p, (finger ? 18 : 9) / view.zoom);
      if (handle) { start(handle.end ? 'end' : 'scale', { ...handle, ids: selected, box: frame }); return; }
      const hit = pick(items, p, (finger ? 14 : 6) / view.zoom);
      if (!hit) {
        const inside = frame && !e.shiftKey && chosen.length > 1 && boxesMeet(frame, { ...p, w: 0, h: 0 });
        if (inside) { start('move', { ids: selected }); return; }
        if (!e.shiftKey) setSelected([]);
        start(finger ? 'pan' : 'band', { view, keep: e.shiftKey ? selected : [] });
        return;
      }
      if (e.shiftKey) { setSelected(selected.includes(hit.id) ? selected.filter((id) => id !== hit.id) : [...selected, hit.id]); return; }
      const ids = selected.includes(hit.id) ? selected : [hit.id];
      setSelected(ids);
      start('move', { ids });
    } else start(tool);
  };

  const newShape = (type, from, to) => {
    const base = { id: newId(), type, color, size, dash };
    return type === 'shape' ? { ...base, kind: shape, ...between(from, to), text: '' } : { ...base, kind: arrow, x1: from.x, y1: from.y, x2: to.x, y2: to.y };
  };

  const onPointerMove = (e) => {
    if (touchesNow.current.has(e.pointerId)) touchesNow.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = drag.current;
    if (!now) {
      if (tool === 'select' && e.pointerType === 'mouse') {
        const p = at(e);
        const handle = handleOf(p, 9 / view.zoom);
        const corner = handle?.corner?.[0];
        e.currentTarget.style.cursor = corner ? (corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize') : handle ? 'crosshair' : pick(items, p, 6 / view.zoom) ? 'move' : 'default';
      }
      return;
    }
    if (now.mode === 'pinch') {
      if (touchesNow.current.size < 2) return;
      const [a, b] = [...touchesNow.current.values()];
      const rect = board.current.getBoundingClientRect();
      const zoom = Math.min(4, Math.max(0.2, (now.view.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / (now.gap || 1)));
      const point = [(now.mid.x - rect.left) / now.view.zoom + now.view.x, (now.mid.y - rect.top) / now.view.zoom + now.view.y];
      setView({ zoom, x: point[0] - ((a.x + b.x) / 2 - rect.left) / zoom, y: point[1] - ((a.y + b.y) / 2 - rect.top) / zoom });
      return;
    }
    if (e.pointerId !== now.pointer) return;
    if (!now.moved && now.mode !== 'draw' && now.mode !== 'erase' && Math.hypot(e.clientX - now.x, e.clientY - now.y) < 4) return; // a click with an unsteady hand
    now.moved = true;
    const p = at(e);
    const [dx, dy] = [p.x - now.from.x, p.y - now.from.y];
    const change = (fn) => { now.result = now.base.map((item) => (now.ids.includes(item.id) ? fn(item) : item)); setDraft(now.result); };
    if (now.mode === 'pan') setView({ ...now.view, x: now.view.x - (e.clientX - now.x) / now.view.zoom, y: now.view.y - (e.clientY - now.y) / now.view.zoom });
    else if (now.mode === 'draw') {
      if (Math.hypot(p.x - now.last.x, p.y - now.last.y) < 1.5 / view.zoom) return;
      now.last = p;
      now.item = { ...now.item, points: [...now.item.points, [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]] };
      setDraft([...now.base, now.item]);
    } else if (now.mode === 'erase') erase(now, p);
    else if (now.mode === 'move') change((item) => move(item, dx, dy));
    else if (now.mode === 'scale') {
      const { box, corner: [, cx, cy] } = now;
      const least = 4;
      let w = Math.max(least, box.w + (cx ? dx : -dx));
      let h = Math.max(least, box.h + (cy ? dy : -dy));
      const words = now.base.some((item) => now.ids.includes(item.id) && item.type === 'text');
      if ((e.shiftKey || words) && box.w && box.h) { const by = Math.max(w / box.w, h / box.h); w = box.w * by; h = box.h * by; }
      const to = { w, h, x: cx ? box.x : box.x + box.w - w, y: cy ? box.y : box.y + box.h - h };
      change((item) => resize(item, box, to));
    } else if (now.mode === 'end') {
      change((item) => {
        const other = now.end === 2 ? { x: item.x1, y: item.y1 } : { x: item.x2, y: item.y2 };
        const q = endPoint('arrow', other, p, e.shiftKey);
        return now.end === 2 ? { ...item, x2: q.x, y2: q.y } : { ...item, x1: q.x, y1: q.y };
      });
    } else if (now.mode === 'band') {
      const box = between(now.from, p);
      setBand(box);
      setSelected([...new Set([...now.keep, ...items.filter((item) => { const b = bounds(item); return b.x >= box.x && b.y >= box.y && b.x + b.w <= box.x + box.w && b.y + b.h <= box.y + box.h; }).map((item) => item.id)])]);
    } else if (now.mode === 'shape' || now.mode === 'arrow') {
      now.item = { ...newShape(now.mode, now.from, endPoint(now.mode, now.from, p, e.shiftKey)), id: now.item?.id || newId() };
      setDraft([...now.base, now.item]);
    }
  };

  const onPointerUp = (e) => {
    touchesNow.current.delete(e.pointerId);
    const now = drag.current;
    if (!now) return;
    if (now.mode === 'pinch') { if (!touchesNow.current.size) drag.current = null; return; }
    if (e.pointerId !== now.pointer) return;
    drag.current = null;
    setDraft(null);
    setBand(null);
    if (now.mode === 'draw') commit([...now.base, now.item]);
    else if (now.mode === 'erase') { if (now.result.length !== now.base.length) commit(now.result); } else if (now.mode === 'shape') {
      if (now.item && (now.item.w > 2 || now.item.h > 2)) add(now.item);
      else if (!now.moved && e.type === 'pointerup') add(newShape('shape', { x: now.from.x - 70, y: now.from.y - 40 }, { x: now.from.x + 70, y: now.from.y + 40 })); // a click places one
    } else if (now.mode === 'arrow') { if (now.item) add(now.item); } else if (now.mode === 'text') {
      if (e.type !== 'pointerup') return;
      const hit = pick(items, now.from, 4 / view.zoom);
      if (hit?.type === 'text' || hit?.type === 'shape') edit(hit); else write(now.from);
    } else if (now.result) commit(now.result);
  };

  const onDoubleClick = (e) => {
    if (tool !== 'select' || !loaded) return;
    const p = at(e);
    const hit = pick(items, p, 6 / view.zoom);
    if (!hit) write(p); else if (hit.type === 'text' || hit.type === 'shape') edit(hit);
  };

  // --- commands

  const chooseTool = (next, kind) => {
    setTool(next);
    if (next !== 'select') setSelected([]);
    if (next === 'shape' && kind) setShape(kind);
    if (next === 'arrow' && kind) {
      setArrow(kind === 'dashed' ? 'straight' : kind);
      if (kind === 'dashed' || kind === 'straight') setDash(kind === 'dashed');
    }
  };
  const lead = tool === 'select' ? chosen[0] : undefined;
  const letters = lead ? lead.type === 'text' : tool === 'text';
  const lined = lead ? chosen.some((item) => item.type !== 'text' && item.type !== 'image') : tool === 'shape' || tool === 'arrow';
  const style = {
    color: lead?.color ?? color, ink: look.ink,
    size: !lead ? size : letters ? Math.min(24, Math.max(1, Math.round(lead.font / FONT))) : lead.size,
    font: letters ? lead?.font ?? size * FONT : undefined,
    dash: lined ? lead?.dash ?? dash : undefined,
  };
  const restyle = (patch) => {
    if ('color' in patch) setColor(patch.color);
    if ('size' in patch) setSize(patch.size);
    if ('dash' in patch) setDash(patch.dash);
    if (!chosen.length) { if (tool === 'eraser') setTool('pen'); return; }
    replace((item) => {
      if ('size' in patch && item.type === 'text') { const font = patch.size * FONT; return { ...item, font, ...measure(item.text, font, look) }; }
      return { ...item, ...patch };
    }, `${Object.keys(patch)[0]} ${selected.join()}`);
  };
  const clearBoard = () => { commit([]); setSelected([]); setView(START); };
  const savePicture = () => {
    const link = document.createElement('a');
    link.download = 'whiteboard.png';
    link.href = toPicture(items, look, { scale: 2, background: getComputedStyle(canvas.current).backgroundColor }) || '';
    link.click();
  };
  const everything = boundsOf(items);
  const visible = { x: view.x, y: view.y, w: area.w / view.zoom, h: area.h / view.zoom };
  const cutOff = everything && area.w > 0 && (everything.x < visible.x || everything.y < visible.y || everything.x + everything.w > visible.x + visible.w || everything.y + everything.h > visible.y + visible.h);
  const showAll = () => {
    const b = everything;
    if (!b || (b.x >= 0 && b.y >= 0 && b.x + b.w <= area.w && b.y + b.h <= area.h)) { setView(START); return; }
    const zoom = Math.min(1, (area.w - 48) / (b.w || 1), (area.h - 48) / (b.h || 1));
    setView({ zoom, x: b.x + b.w / 2 - area.w / 2 / zoom, y: b.y + b.h / 2 - area.h / 2 / zoom });
  };

  const keys = useRef(null);
  keys.current = (e) => {
    if (document.querySelector('dialog[open]') || typing(e.target)) return;
    const key = e.key.toLowerCase();
    const did = () => e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      if (e.altKey) return;
      if (key === 'z' || key === 'y') { did(); if (key === 'y' || e.shiftKey) redo(); else undo(); } else if (key === 'a') { did(); setTool('select'); setSelected(items.map((item) => item.id)); } else if (key === 'd') { did(); paste(chosen); } else if (key === 'c' && chosen.length) clip.current = chosen;
      else if (key === 'x' && chosen.length) { clip.current = chosen; removeChosen(); } else if (key === 'v' && clip.current.length) { did(); paste(clip.current); clip.current = clip.current.map((item) => move(item, 16, 16)); }
      return;
    }
    if (e.altKey) return;
    if (key === ' ' && !e.target.closest?.('button, a')) { did(); space.current = true; } else if (key === 'escape') {
      if (selected.length) setSelected([]); else if (tool !== 'select') setTool('select'); else if (fullscreen) setFullscreen(false);
    } else if ((key === 'delete' || key === 'backspace') && chosen.length) { did(); removeChosen(); } else if (key === 'enter' && chosen.length === 1 && (lead?.type === 'text' || lead?.type === 'shape') && !e.target.closest?.('button, a')) { did(); edit(lead); } else if (key.startsWith('arrow') && chosen.length && !e.target.closest?.('input')) {
      did();
      const by = e.shiftKey ? 10 : 1;
      replace((item) => move(item, { arrowleft: -by, arrowright: by }[key] || 0, { arrowup: -by, arrowdown: by }[key] || 0), `move ${selected.join()}`);
    } else if (KEYS[key] && !e.shiftKey) chooseTool(KEYS[key]);
  };
  useEffect(() => {
    const down = (e) => keys.current(e);
    const up = (e) => { if (e.key === ' ') space.current = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  // --- what lies over the drawing

  const [fx, fy] = frame ? screen(frame.x, frame.y) : [0, 0];
  const [fw, fh] = frame ? [frame.w * view.zoom, frame.h * view.zoom] : [0, 0];
  const single = chosen.length === 1 ? chosen[0] : null;
  const bandAt = band && screen(band.x, band.y);
  const editAt = editing && screen(editing.x, editing.y);
  const barTop = fy + fh + 14 + 40 > area.h ? Math.max(4, fy - 50) : fy + fh + 14;

  return (
    <Workspace id="draw" icon={PenTool} title="Whiteboard" description="Sketch a flow or a message layout. The drawing stays in this browser." flush>
      <div className={`flex min-h-0 flex-1 flex-col ${fullscreen ? 'fixed inset-0 z-50 bg-[var(--card)]' : ''}`}>
        <Toolbar
          tool={tool} shape={shape} arrow={arrow === 'straight' && dash ? 'dashed' : arrow} onTool={chooseTool} style={style} onStyle={restyle}
          canUndo={doc.past.length > 0} canRedo={doc.future.length > 0} onUndo={undo} onRedo={redo} empty={!items.length}
          grid={grid} onGrid={() => setGrid(!grid)} onClear={clearBoard} onSave={savePicture} fullscreen={fullscreen} onFullscreen={() => setFullscreen(!fullscreen)}
        />
        {tooLarge && <p role="status" className="border-b border-[var(--border)] px-3 py-1.5 text-xs text-warn">This drawing is too large for the browser to keep. Save it as an image before you leave.</p>}
        <div ref={board} className={`relative overflow-hidden ${fullscreen ? 'min-h-0 flex-1' : 'h-[70vh] lg:h-auto lg:min-h-0 lg:flex-1'}`}>
          <canvas
            ref={canvas} aria-label="Board" data-ready={loaded}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onDoubleClick={onDoubleClick}
            className={`absolute inset-0 block h-full w-full touch-none bg-[var(--card)] ${grid ? 'fx-dots' : ''}`}
            style={{ cursor: { select: 'default', text: 'text' }[tool] || 'crosshair', ...(grid && { backgroundSize: `${18 * view.zoom}px ${18 * view.zoom}px`, backgroundPosition: `${-view.x * view.zoom}px ${-view.y * view.zoom}px` }) }}
          />
          <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
            {frame && !editing && (single?.type === 'arrow'
              ? [[single.x1, single.y1], [single.x2, single.y2]].map(([x, y], i) => { const [cx, cy] = screen(x, y); return <circle key={i} cx={cx} cy={cy} r="5" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.5" />; })
              : <>
                <rect data-testid="selection" x={fx - PAD} y={fy - PAD} width={fw + PAD * 2} height={fh + PAD * 2} fill="none" stroke="var(--primary)" strokeWidth="1" strokeDasharray={single ? undefined : '4 3'} />
                {CORNERS.map(([id, cx, cy]) => <rect key={id} x={fx - PAD + cx * (fw + PAD * 2) - 4} y={fy - PAD + cy * (fh + PAD * 2) - 4} width="8" height="8" rx="2" fill="var(--card)" stroke="var(--primary)" strokeWidth="1.5" />)}
              </>)}
            {band && <rect x={bandAt[0]} y={bandAt[1]} width={band.w * view.zoom} height={band.h * view.zoom} fill="var(--primary-faint)" stroke="var(--primary)" strokeWidth="1" />}
          </svg>
          {editing && (
            <textarea
              key={`${editing.id} ${editing.x} ${editing.y}`} ref={text} {...PLAIN_TEXT} aria-label="Text on the board" defaultValue={editing.value} rows={1}
              onBlur={(e) => finishText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }}
              className={`field-sizing-content absolute z-10 resize-none overflow-hidden rounded-sm bg-transparent p-0 outline-1 outline-offset-4 outline-dashed outline-[var(--primary)] ${editing.label ? 'text-center' : 'whitespace-pre'}`}
              style={{
                font: `${editing.font * view.zoom}px/${LINE} ${look.family}`, color: editing.color === INK ? look.ink : editing.color, minWidth: '1ch',
                ...(editing.label ? { left: editAt[0] + 8 * view.zoom, top: editAt[1] + (editing.h * view.zoom) / 2, width: Math.max(40, (editing.w - 16) * view.zoom), transform: 'translateY(-50%)' } : { left: editAt[0], top: editAt[1] }),
              }}
            />
          )}
          {frame && !editing && !draft && !band && (
            <div role="group" aria-label="Selection" className="absolute z-10 flex rounded-xl border border-[var(--border)] bg-[var(--card)] p-0.5 shadow-lg" style={{ top: barTop, left: Math.max(4, Math.min(area.w - 104, fx + fw / 2 - 48)) }}>
              {(single?.type === 'text' || single?.type === 'shape') && <button type="button" title="Edit the text (Enter)" aria-label="Edit the text" onClick={() => edit(single)} className="fx-icon-btn"><SquarePen aria-hidden="true" /></button>}
              <button type="button" title="Duplicate (Ctrl+D)" aria-label="Duplicate" onClick={() => paste(chosen)} className="fx-icon-btn"><CopyPlus aria-hidden="true" /></button>
              <button type="button" title="Delete (Del)" aria-label="Delete" onClick={removeChosen} className="fx-icon-btn hover:text-bad"><Trash2 aria-hidden="true" /></button>
            </div>
          )}
          {loaded && !shown.length && !editing && <p className="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 text-center text-sm text-[var(--text-muted)]">Pick a shape, an arrow or the pen to start. Double-click anywhere to write.</p>}
          {(cutOff || view.zoom !== 1) && <button type="button" onClick={showAll} className="fx-btn-secondary fx-btn-sm absolute bottom-2.5 right-2.5 z-10"><Scan className="h-3.5 w-3.5" aria-hidden="true" /> {cutOff ? 'Show everything' : `${Math.round(view.zoom * 100)}%`}</button>}
        </div>
      </div>
    </Workspace>
  );
}
