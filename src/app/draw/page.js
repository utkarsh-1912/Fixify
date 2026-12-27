"use client";
import { useRef, useState, useEffect } from "react";
import { Download, Maximize2, PenTool, Pencil, Redo2, Trash2, Type, Undo2, X } from 'lucide-react';
import Tabs from '@/components/Tabs';
import Workspace from '@/components/Workspace';

const TOOLS = [{ id: "pen", label: "Pen", icon: Pencil }, { id: "text", label: "Text", icon: Type }];

export default function WhiteboardPage() {
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);

  const [drawing, setDrawing] = useState(false);
  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState("#18181b");
  const [lineWidth, setLineWidth] = useState(3);
  const [text, setText] = useState("");
  const [fullscreen, setFullscreen] = useState(false);

  const undoStack = useRef([]);
  const [steps, setSteps] = useState({ undo: false, redo: false });
  const countSteps = () => setSteps({ undo: undoStack.current.length > 1, redo: redoStack.current.length > 0 });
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
    if (undoStack.current.length < 2) return;
    redoStack.current.push(undoStack.current.pop());
    show(undoStack.current.at(-1));
    countSteps();
  };
  const redo = () => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(next);
    show(next);
    countSteps();
  };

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
      redoStack.current = [];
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
    redoStack.current = [];
    saveState();
  };

  const clearCanvas = () => {
    ctxRef.current.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    redoStack.current = [];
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
      description="Sketch a flow or a message layout. The drawing stays in this browser."
      flush
    >

      <div role="toolbar" aria-label="Drawing tools" className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs ${fullscreen ? "fixed left-3 top-3 z-50 rounded-lg border shadow-xl" : ""}`}>
        <Tabs label="Tool" options={TOOLS} value={tool} onChange={setTool} />
        {tool === "text" && <input type="text" aria-label="Text to place" placeholder="Type, then click the board" value={text} onChange={(e) => setText(e.target.value)} className="fx-input w-52" />}
        <input type="color" aria-label="Color" title="Color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-9 cursor-pointer rounded-md border border-[var(--border)] bg-[var(--background)] p-1" />
        <label className="flex items-center gap-2 text-[var(--text-muted)]">Size <input type="range" min="1" max="10" value={lineWidth} onChange={(e) => setLineWidth(Number(e.target.value))} className="w-24" /></label>
        <div className="ml-auto flex items-center gap-0.5">
          <button type="button" onClick={undo} disabled={!steps.undo} className="fx-icon-btn" title="Undo" aria-label="Undo"><Undo2 aria-hidden="true" /></button>
          <button type="button" onClick={redo} disabled={!steps.redo} className="fx-icon-btn" title="Redo" aria-label="Redo"><Redo2 aria-hidden="true" /></button>
          <button type="button" onClick={clearCanvas} className="fx-icon-btn hover:text-bad" title="Clear the board" aria-label="Clear the board"><Trash2 aria-hidden="true" /></button>
          <button type="button" onClick={downloadCanvas} className="fx-icon-btn" title="Save as an image" aria-label="Save as an image"><Download aria-hidden="true" /></button>
          <button type="button" onClick={toggleFullscreen} className="fx-icon-btn" title={fullscreen ? "Exit full screen" : "Full screen"} aria-label={fullscreen ? "Exit full screen" : "Full screen"}>{fullscreen ? <X aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}</button>
        </div>
      </div>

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
    </Workspace>
  );
}
