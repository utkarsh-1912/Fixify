"use client";
import { useRef, useState, useEffect } from "react";
import { Download, Eraser, Grid3x3, Maximize2, MoveUpRight, PenTool, Pencil, Redo2, Square, Trash2, Type, Undo2, X } from 'lucide-react';
import Tabs from '@/components/Tabs';
import Workspace from '@/components/Workspace';
import { useStoredState } from '@/lib/useStoredState';
import { drawArrow, endPoint, isBlank } from './shapes';

const TOOLS = [
  { id: "pen", label: "Pen", icon: Pencil },
  { id: "arrow", label: "Arrow", icon: MoveUpRight },
  { id: "box", label: "Box", icon: Square },
  { id: "text", label: "Text", icon: Type },
  { id: "eraser", label: "Eraser", icon: Eraser },
];
// The first colour is the theme's own text colour, so it shows on a light and on a dark board.
const INK = "ink";
const COLORS = [[INK, "Black or white"], ["#64748b", "Slate"], ["#2563eb", "Blue"], ["#16a34a", "Green"], ["#d97706", "Amber"], ["#dc2626", "Red"]];
const inkColor = () => {
  const value = getComputedStyle(document.body).getPropertyValue("--foreground").trim();
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : "#18181b";
};
// How large each tool draws for a step of the Size slider, in pixels.
const SCALE = { text: 5, eraser: 4 };

export default function WhiteboardPage() {
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);

  const stroke = useRef(null); // what is being drawn: { tool, from, last }
  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState("#18181b");
  const [lineWidth, setLineWidth] = useState(3);
  const [text, setText] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [ink, setInk] = useState("#18181b");
  const [grid, setGrid] = useStoredState("fixify-draw-grid", true, { parse: (t) => t === "true", format: String });

  const undoStack = useRef([]);
  const [steps, setSteps] = useState({ undo: false, redo: false, blank: true });
  const countSteps = () => setSteps({ undo: undoStack.current.length > 1, redo: redoStack.current.length > 0, blank: !undoStack.current.length || isBlank(undoStack.current.at(-1)) });
  const redoStack = useRef([]);
  const [isLoaded, setIsLoaded] = useState(false);

  // ✅ init once & load saved states
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctxRef.current = ctx;

    resizeCanvas();

    // Load canvas settings
    const savedTool = localStorage.getItem('fixify-draw-tool');
    if (savedTool) setTool(savedTool);
    const savedColor = localStorage.getItem('fixify-draw-color');
    setInk(inkColor());
    setColor(savedColor || inkColor());
    const savedWidth = localStorage.getItem('fixify-draw-width');
    if (savedWidth) setLineWidth(Number(savedWidth));
    const savedText = localStorage.getItem('fixify-draw-text');
    if (savedText) setText(savedText);

    // Load canvas image
    const savedDataUrl = localStorage.getItem("fixify-whiteboard-data");
    if (savedDataUrl) {
      const img = new Image();
      img.onload = () => {
        if (!canvasRef.current) return; // page was left before the image finished loading
        growCanvas(img.width, img.height); // it may have been drawn in a larger window
        ctx.drawImage(img, 0, 0);
        saveState(); // push loaded state to undoStack
      };
      img.onerror = saveState; // an unreadable picture must not block drawing
      img.src = savedDataUrl;
    } else {
      saveState();
    }

    setIsLoaded(true);

    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(canvas.parentElement);
    window.addEventListener("resize", resizeCanvas);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resizeCanvas);
    };
    // Runs once: the board is set up and the saved drawing restored when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save settings on change
  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    localStorage.setItem('fixify-draw-tool', tool);
  }, [tool, isLoaded]);

  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    localStorage.setItem('fixify-draw-color', color);
  }, [color, isLoaded]);

  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    localStorage.setItem('fixify-draw-width', String(lineWidth));
  }, [lineWidth, isLoaded]);

  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    localStorage.setItem('fixify-draw-text', text);
  }, [text, isLoaded]);

  // Fit the canvas to its pane, or to the window in fullscreen. It only grows, so nothing drawn is cropped or
  // scaled when a pane or the window gets smaller; the pane scrolls instead.
  const resizeCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    if (!canvas || !ctx) return;
    const pane = canvas.parentElement;
    const full = canvas.dataset.fullscreen === "true";
    growCanvas(full ? window.innerWidth : pane.clientWidth, full ? window.innerHeight : pane.clientHeight);
  };

  const growCanvas = (minWidth, minHeight) => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    const width = Math.max(1, canvas.width, minWidth);
    const height = Math.max(1, canvas.height, minHeight);
    if (width === canvas.width && height === canvas.height) return;
    const drawing = canvas.width && canvas.height ? ctx.getImageData(0, 0, canvas.width, canvas.height) : null;
    const { strokeStyle, fillStyle, lineWidth: penWidth, lineCap, lineJoin, globalCompositeOperation, font } = ctx; // setting the size resets these
    canvas.width = width;
    canvas.height = height;
    Object.assign(ctx, { strokeStyle, fillStyle, lineWidth: penWidth, lineCap, lineJoin, globalCompositeOperation, font });
    if (drawing) ctx.putImageData(drawing, 0, 0);
  };

  const pointer = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  // ✅ use ImageData for undo/redo
  const saveState = () => {
    const canvas = canvasRef.current;
    if (!canvas || !ctxRef.current || canvas.width < 1 || canvas.height < 1) return;
    undoStack.current.push(ctxRef.current.getImageData(0, 0, canvas.width, canvas.height));
    if (undoStack.current.length > 50) undoStack.current.shift();
    countSteps();

    // Persist drawing
    if (isLoaded) {
      try {
        const dataUrl = canvas.toDataURL();
        localStorage.setItem("fixify-whiteboard-data", dataUrl);
      } catch (e) {
        console.warn("Failed to save whiteboard image to localStorage", e);
      }
    }
  };

  const show = (state) => {
    const canvas = canvasRef.current;
    ctxRef.current.clearRect(0, 0, canvas.width, canvas.height); // the canvas may have grown since
    ctxRef.current.putImageData(state, 0, 0);
    try {
      localStorage.setItem("fixify-whiteboard-data", canvas.toDataURL());
    } catch (e) {
      console.warn("Failed to save whiteboard image to localStorage", e);
    }
  };

  // The top of the undo stack is what the board shows now.
  const undo = () => {
    if (stroke.current || undoStack.current.length < 2) return;
    redoStack.current.push(undoStack.current.pop());
    show(undoStack.current.at(-1));
    countSteps();
  };
  const redo = () => {
    if (stroke.current || !redoStack.current.length) return;
    const next = redoStack.current.pop();
    undoStack.current.push(next);
    show(next);
    countSteps();
  };

  const finish = () => {
    ctxRef.current.globalCompositeOperation = "source-over";
    stroke.current = null;
    redoStack.current = [];
    saveState();
  };

  const line = (from, to) => {
    const ctx = ctxRef.current;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  };

  const handleStart = (e) => {
    // The undo stack is empty only while a saved drawing is still loading.
    if (!e.isPrimary || e.button !== 0 || stroke.current || !undoStack.current.length) return;
    const ctx = ctxRef.current;
    const at = pointer(e);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth * (tool === "eraser" ? SCALE.eraser : 1);
    if (tool === "text") {
      if (!text) return;
      ctx.font = `${lineWidth * SCALE.text}px Arial`;
      ctx.fillText(text, at.x, at.y);
      finish();
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId); // a line continues when the pointer leaves the board
    stroke.current = { tool, from: at, last: at };
    if (tool === "eraser") ctx.globalCompositeOperation = "destination-out";
    if (tool === "pen" || tool === "eraser") { // a click leaves a dot
      ctx.beginPath();
      ctx.arc(at.x, at.y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const handleMove = (e) => {
    const now = stroke.current;
    if (!now || !e.isPrimary) return;
    const at = pointer(e);
    if (now.tool === "pen" || now.tool === "eraser") line(now.last, at);
    else {
      const ctx = ctxRef.current;
      const to = endPoint(now.tool, now.from, at, e.shiftKey);
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      ctx.putImageData(undoStack.current.at(-1), 0, 0);
      if (now.tool === "arrow") drawArrow(ctx, now.from, to, lineWidth);
      else ctx.strokeRect(now.from.x, now.from.y, to.x - now.from.x, to.y - now.from.y);
    }
    now.last = at;
  };

  const handleEnd = (e) => {
    const now = stroke.current;
    if (!now || !e.isPrimary) return;
    if ((now.tool === "arrow" || now.tool === "box") && now.last === now.from) stroke.current = null; // a click without a drag draws no shape
    else finish();
  };

  const clearCanvas = () => {
    ctxRef.current.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    redoStack.current = [];
    saveState();
  };

  const downloadCanvas = () => {
    // The board itself is see-through; the picture gets the board's colour, without the dots.
    const board = canvasRef.current;
    const picture = document.createElement("canvas");
    picture.width = board.width;
    picture.height = board.height;
    const ctx = picture.getContext("2d");
    ctx.fillStyle = getComputedStyle(board).backgroundColor;
    ctx.fillRect(0, 0, picture.width, picture.height);
    ctx.drawImage(board, 0, 0);
    const link = document.createElement("a");
    link.download = "whiteboard.png";
    link.href = picture.toDataURL();
    link.click();
  };

  const toggleFullscreen = () => {
    setFullscreen((prev) => !prev);
    requestAnimationFrame(resizeCanvas);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (document.querySelector("dialog[open]") || e.target.closest?.("input[type=text], textarea, select")) return;
      if (e.key === "Escape" && fullscreen) return toggleFullscreen();
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      e.preventDefault();
      if (key === "y" || e.shiftKey) redo();
      else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const pickColor = (value) => {
    const next = value === INK ? inkColor() : value;
    if (value === INK) setInk(next);
    setColor(next);
    if (tool === "eraser") setTool("pen");
  };
  const pixels = lineWidth * (SCALE[tool] ?? 1);

  return (
    <Workspace
      id="draw"
      icon={PenTool} title="Whiteboard"
      description="Sketch a flow or a message layout. The drawing stays in this browser."
      flush
    >

      <div role="toolbar" aria-label="Drawing tools" className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs ${fullscreen ? "fixed left-3 top-3 z-50 max-w-[calc(100vw-1.5rem)] rounded-xl border shadow-xl" : ""}`}>
        <Tabs compact label="Tool" options={TOOLS} value={tool} onChange={setTool} />
        {tool === "text" && <input type="text" aria-label="Text to place" placeholder="Type, then click the board" value={text} onChange={(e) => setText(e.target.value)} className="fx-input w-52" />}
        <div role="group" aria-label="Color" className="flex items-center gap-0.5">
          {COLORS.map(([value, name]) => {
            const active = color.toLowerCase() === (value === INK ? ink : value);
            return (
              <button key={value} type="button" aria-pressed={active} aria-label={name} title={name} onClick={() => pickColor(value)} className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border ${active ? "border-[var(--foreground)]" : "border-transparent hover:border-[var(--border)]"}`}>
                <span className="h-4 w-4 rounded-full" style={{ background: value === INK ? "var(--foreground)" : value }} />
              </button>
            );
          })}
          <input type="color" aria-label="Another color" title="Another color" value={color} onChange={(e) => pickColor(e.target.value)} className="ml-1 h-7 w-9 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--background)] p-1" />
        </div>
        <label className="flex items-center gap-1.5 text-[var(--text-muted)] sm:gap-2">
          Size
          <input type="range" min="1" max="24" value={lineWidth} onChange={(e) => setLineWidth(Number(e.target.value))} className="w-16 sm:w-24" />
          <span aria-hidden="true" className="hidden h-6 w-6 items-center justify-center sm:flex">
            {tool === "text" ? <Type className="h-4 w-4" /> : <span className={`rounded-full ${tool === "eraser" ? "border border-[var(--foreground)]" : ""}`} style={{ width: Math.min(pixels, 24), height: Math.min(pixels, 24), background: tool === "eraser" ? "transparent" : color }} />}
          </span>
          <output className="w-9 sm:w-10 font-mono tabular-nums">{pixels}px</output>
        </label>
        <div className="ml-auto flex items-center gap-0.5">
          <button type="button" onClick={undo} disabled={!steps.undo} className="fx-icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo"><Undo2 aria-hidden="true" /></button>
          <button type="button" onClick={redo} disabled={!steps.redo} className="fx-icon-btn" title="Redo (Ctrl+Y)" aria-label="Redo"><Redo2 aria-hidden="true" /></button>
          <span aria-hidden="true" className="mx-1.5 h-4 w-px bg-[var(--border)]" />
          <button type="button" aria-pressed={grid} onClick={() => setGrid(!grid)} className={`fx-icon-btn ${grid ? "bg-[var(--card-hover)] !text-[var(--foreground)]" : ""}`} title={grid ? "Hide the dots" : "Show the dots"} aria-label="Dots"><Grid3x3 aria-hidden="true" /></button>
          <button type="button" onClick={clearCanvas} disabled={steps.blank} className="fx-icon-btn hover:text-bad" title="Clear the board" aria-label="Clear the board"><Trash2 aria-hidden="true" /></button>
          <button type="button" onClick={downloadCanvas} disabled={steps.blank} className="fx-icon-btn" title="Save as an image" aria-label="Save as an image"><Download aria-hidden="true" /></button>
          <button type="button" onClick={toggleFullscreen} className="fx-icon-btn" title={fullscreen ? "Exit full screen (Esc)" : "Full screen"} aria-label={fullscreen ? "Exit full screen" : "Full screen"}>{fullscreen ? <X aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}</button>
        </div>
      </div>

      {/* Canvas */}
      <div className="h-[75vh] overflow-auto lg:h-auto lg:min-h-0 lg:flex-1">
      <canvas
        ref={canvasRef}
        onPointerDown={handleStart}
        onPointerMove={handleMove}
        onPointerUp={handleEnd}
        onPointerCancel={handleEnd}
        data-fullscreen={fullscreen}
        className={`block cursor-crosshair touch-none bg-[var(--card)] ${grid ? "fx-dots" : ""} ${fullscreen ? "fixed inset-0 z-40" : ""}`}
      />
      </div>
    </Workspace>
  );
}
