"use client";
import { useRef, useState, useEffect } from "react";
import {
  ArrowPathIcon,
  TrashIcon,
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  ArrowsPointingOutIcon,
  XMarkIcon,
  PencilIcon,
} from "@heroicons/react/24/outline";
import { PenTool } from 'lucide-react';
import Workspace from '@/components/Workspace';

export default function WhiteboardPage() {
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);

  const [drawing, setDrawing] = useState(false);
  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState("#dc2626");
  const [lineWidth, setLineWidth] = useState(3);
  const [text, setText] = useState("");
  const [fullscreen, setFullscreen] = useState(false);

  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const [isLoaded, setIsLoaded] = useState(false);

  // ✅ init once & load saved states
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctxRef.current = ctx;

    resizeCanvas();

    // Load canvas settings
    const savedTool = localStorage.getItem('fixify-draw-tool');
    if (savedTool) setTool(savedTool);
    const savedColor = localStorage.getItem('fixify-draw-color');
    if (savedColor) setColor(savedColor);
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

  // ✅ reapply styles whenever state changes
  useEffect(() => {
    if (ctxRef.current) {
      ctxRef.current.strokeStyle = color;
      ctxRef.current.lineWidth = lineWidth;
    }
  }, [color, lineWidth]);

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
    const { strokeStyle, fillStyle, lineWidth: penWidth, lineCap, font } = ctx; // setting the size resets these
    canvas.width = width;
    canvas.height = height;
    Object.assign(ctx, { strokeStyle, fillStyle, lineWidth: penWidth, lineCap, font });
    if (drawing) ctx.putImageData(drawing, 0, 0);
  };

  // ✅ always recalc bounding rect
  const getPointerPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    if (e.touches && e.touches.length > 0) {
      return {
        x: e.touches[0].clientX - rect.left,
        y: e.touches[0].clientY - rect.top,
      };
    } else {
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    }
  };

  // ✅ use ImageData for undo/redo
  const saveState = () => {
    const canvas = canvasRef.current;
    if (!canvas || !ctxRef.current || canvas.width < 1 || canvas.height < 1) return;
    undoStack.current.push(ctxRef.current.getImageData(0, 0, canvas.width, canvas.height));
    if (undoStack.current.length > 50) undoStack.current.shift();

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

  const restoreState = (stack, opposite) => {
    if (!stack.current.length) return;
    const canvas = canvasRef.current;
    if (!canvas || canvas.width < 1 || canvas.height < 1) return;
    const last = stack.current.pop();
    ctxRef.current.putImageData(last, 0, 0);
    opposite.current.push(ctxRef.current.getImageData(0, 0, canvas.width, canvas.height));

    // Persist drawing
    try {
      const dataUrl = canvas.toDataURL();
      localStorage.setItem("fixify-whiteboard-data", dataUrl);
    } catch (e) {
      console.warn("Failed to save whiteboard image to localStorage", e);
    }
  };

  const undo = () => restoreState(undoStack, redoStack);
  const redo = () => restoreState(redoStack, undoStack);

  const handleStart = (e) => {
    e.preventDefault();
    const { x, y } = getPointerPos(e);
    if (tool === "pen") {
      ctxRef.current.beginPath();
      ctxRef.current.moveTo(x, y);
      setDrawing(true);
    } else if (tool === "text" && text) {
      ctxRef.current.fillStyle = color;
      ctxRef.current.font = `${lineWidth * 5}px Arial`;
      ctxRef.current.fillText(text, x, y);
      saveState();
    }
  };

  const handleMove = (e) => {
    if (!drawing) return;
    e.preventDefault();
    const { x, y } = getPointerPos(e);
    ctxRef.current.lineTo(x, y);
    ctxRef.current.stroke();
  };

  const handleEnd = (e) => {
    if (!drawing) return;
    e.preventDefault();
    ctxRef.current.closePath();
    setDrawing(false);
    saveState();
    redoStack.current = [];
  };

  const clearCanvas = () => {
    ctxRef.current.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    saveState();
  };

  const downloadCanvas = () => {
    const link = document.createElement("a");
    link.download = "whiteboard.png";
    link.href = canvasRef.current.toDataURL();
    link.click();
  };

  const toggleFullscreen = () => {
    setFullscreen((prev) => !prev);
    requestAnimationFrame(resizeCanvas);
  };

  return (
    <Workspace
      id="draw"
      icon={PenTool} title="Whiteboard"
      actions={<>
<button
          onClick={toggleFullscreen}
          className="flex items-center gap-1.5 px-4 py-2 bg-[var(--card-hover)] hover:bg-[var(--card-hover)] text-[var(--foreground)] font-semibold rounded-lg shadow text-xs transition-colors"
        >
          {fullscreen ? (
            <>
              <XMarkIcon className="w-4 h-4" /> <span className="hidden sm:inline">Exit Fullscreen</span>
            </>
          ) : (
            <>
              <ArrowsPointingOutIcon className="w-4 h-4" /> <span className="hidden sm:inline">Fullscreen</span>
            </>
          )}
        </button>
      </>}
      left={<>
      {!fullscreen && (
        <div className="flex flex-col gap-4 bg-[var(--card)] p-4 rounded-xl border border-[var(--border)] font-mono text-xs text-[var(--foreground)]">
          <div className="flex items-center gap-2">
            <span className="text-[var(--text-muted)]">Tool:</span>
            <select
              value={tool}
              onChange={(e) => setTool(e.target.value)}
              className="border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] px-2.5 py-1.5 rounded-lg outline-none focus:border-ok"
            >
              <option value="pen">Pen</option>
              <option value="text">Text</option>
            </select>
          </div>

          {tool === "text" && (
            <input
              type="text"
              placeholder="Enter text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] px-2.5 py-1.5 rounded-lg outline-none focus:border-ok"
            />
          )}

          <div className="flex items-center gap-2">
            <span className="text-[var(--text-muted)]">Color:</span>
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-10 h-8 cursor-pointer rounded border border-[var(--border)] bg-[var(--background)]"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[var(--text-muted)]">Width:</span>
            <input
              type="range"
              min="1"
              max="10"
              value={lineWidth}
              onChange={(e) => setLineWidth(Number(e.target.value))}
              className="accent-ok"
            />
          </div>

          <div className="flex items-center gap-1 bg-[var(--background)] p-1 rounded-lg border border-[var(--border)]">
            <button onClick={undo} className="p-1.5 hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)] rounded" title="Undo">
              <ArrowUturnLeftIcon className="w-4 h-4" />
            </button>
            <button onClick={redo} className="p-1.5 hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)] rounded" title="Redo">
              <ArrowUturnRightIcon className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button onClick={clearCanvas} className="px-3 py-1.5 bg-bad hover:bg-bad text-[var(--background)] font-bold rounded-lg flex items-center gap-1 shadow">
              <TrashIcon className="w-4 h-4" /> <span className="inline">Clear</span>
            </button>
            <button onClick={downloadCanvas} className="px-3 py-1.5 bg-[var(--card-hover)] hover:bg-[var(--card-hover)] text-[var(--foreground)] font-bold rounded-lg flex items-center gap-1 shadow">
              <ArrowPathIcon className="w-4 h-4" /> <span className="inline">Save PNG</span>
            </button>
          </div>
        </div>
      )}
      </>}
      leftTitle="Tools" leftWidth={260}
      flush
    >

      {/* Canvas */}
      <div className="h-[75vh] overflow-auto lg:h-auto lg:min-h-0 lg:flex-1">
      <canvas
        ref={canvasRef}
        onMouseDown={handleStart}
        onMouseMove={handleMove}
        onMouseUp={handleEnd}
        onMouseLeave={handleEnd}
        onTouchStart={handleStart}
        onTouchMove={handleMove}
        onTouchEnd={handleEnd}
        data-fullscreen={fullscreen}
        className={`block cursor-crosshair bg-[var(--card)] ${fullscreen ? "fixed inset-0 z-40 touch-none" : ""}`}
      />
      </div>

      {/* Floating toolbox in fullscreen */}
      {fullscreen && (
        <div className="absolute top-4 left-4 z-50 flex flex-col gap-3 bg-[var(--background)] border border-[var(--border)] p-3 rounded-xl shadow-2xl">
          <button
            onClick={() => setTool("pen")}
            className={`p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--foreground)] ${tool === "pen" ? "bg-[var(--card)] border border-[var(--border)]" : ""}`}
            title="Pen"
          >
            <PencilIcon className="w-5 h-5" />
          </button>
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="w-8 h-8 cursor-pointer rounded border border-[var(--border)] bg-[var(--background)]"
            title="Select Color"
          />
          <input
            type="range"
            min="1"
            max="10"
            value={lineWidth}
            onChange={(e) => setLineWidth(Number(e.target.value))}
            className="w-16 accent-ok"
            title="Line Width"
          />
          <hr className="border-[var(--border)]" />
          <button onClick={undo} className="p-2 rounded hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)]" title="Undo">
            <ArrowUturnLeftIcon className="w-5 h-5" />
          </button>
          <button onClick={redo} className="p-2 rounded hover:bg-[var(--card-hover)] text-[var(--text-muted)] hover:text-[var(--foreground)]" title="Redo">
            <ArrowUturnRightIcon className="w-5 h-5" />
          </button>
          <hr className="border-[var(--border)]" />
          <button onClick={clearCanvas} className="p-2 rounded text-bad hover:bg-bad/10" title="Clear Canvas">
            <TrashIcon className="w-5 h-5" />
          </button>
          <button onClick={downloadCanvas} className="p-2 rounded text-[var(--text-muted)] hover:text-[var(--foreground)] hover:bg-[var(--card-hover)]" title="Download Canvas">
            <ArrowPathIcon className="w-5 h-5" />
          </button>
          <button onClick={toggleFullscreen} className="p-2 rounded text-[var(--text-muted)] hover:text-[var(--foreground)] hover:bg-[var(--card-hover)]" title="Exit Fullscreen">
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
      )}
    </Workspace>
  );
}
