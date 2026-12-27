'use client';

import React, { useState, useRef, useEffect } from "react";
import {
  Brain,
  Send,
  PlusCircle,
  AlertCircle,
  CheckCircle,
  Activity,
  Terminal,
  Wifi,
  WifiOff,
  Sparkles,
  ChevronRight,
  X,
  User,
  Bot,
  Zap,
  CloudLightning,
  Globe2, BookText, CircleAlert, ListChecks, ScanLine
} from 'lucide-react';
import { validateFIXMessage } from "@/lib/fixParser";
import TagDetailsModal from "@/components/TagDetailsModal";
import SohVisualizer from "@/components/SohVisualizer";
import { getWorkspaceSession } from "@/lib/workspaceSession";
import Overlay from '@/components/Overlay';
import Workspace from '@/components/Workspace';
import Loader from '@/components/Loader';
import { answerFromLog, mayBeAboutLog } from '@/lib/aura/logAnswers';
import { loadSharedLog } from '@/lib/sharedLog';

const STARTERS = [
  { icon: BookText, title: 'Look up a tag', query: 'What is tag 150?' },
  { icon: ListChecks, title: 'Required fields', query: 'what tags are mandatory in a New Order Single 35=D?' },
  { icon: CircleAlert, title: 'Understand a reject', query: 'Any rejects in my log?' },
  { icon: ScanLine, title: 'Read a message', query: '8=FIX.4.4|9=63|35=0|49=CLIENT|56=BROKER|34=12|52=20261201-09:30:00.000|10=000|' },
];

export default function InterpreterPage() {
  const [messages, setMessages] = useState([
    {
      role: "bot",
      text: "Hello! I am AURA, your AI-powered companion for FIX protocol diagnostics.\n\nYou can ask me general questions about the FIX session layers, or paste a raw FIX message string (beginning with '8=FIX.') to run structural validations and tag lookup audits.",
    }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const chatEndRef = useRef(null);
  const chatInputRef = useRef(null);
  const [hfConnected, setHfConnected] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [activeTag, setActiveTag] = useState(null);
  const [activeVersion, setActiveVersion] = useState("FIX.4.4");
  const [suggestionAlgo, setSuggestionAlgo] = useState("history");

  const getDynamicSuggestions = () => {
    let customDialectTags = [];
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('fixify-custom-dialect');
        if (raw) {
          const parsed = JSON.parse(raw);
          // First few custom tag numbers (the dialect object itself is {version, fields, messages}).
          customDialectTags = Array.isArray(parsed?.fields) ? parsed.fields.map((f) => f.tag).filter((t) => Number.isInteger(t)).slice(0, 5) : [];
        }
      } catch (e) {}
    }

    if (suggestionAlgo === "dialect") {
      if (customDialectTags.length > 0) {
        return customDialectTags.map(tag => ({
          label: `Explain Custom Tag ${tag}`,
          query: `what is tag ${tag} in my custom dialect?`
        })).concat([
          { label: "List all dialect tags", query: "list all custom dialect tags" },
          { label: "Show custom enum values", query: "how do I view custom enum meanings?" }
        ]);
      } else {
        return [
          { label: "Explain custom fields", query: "how do custom fields work in FIX?" },
          { label: "Load custom dialect guide", query: "how do I upload a QuickFIX XML data dictionary?" },
          { label: "Verify custom tags", query: "where are custom tags defined?" },
          { label: "Standard vs Dialect enums", query: "difference between standard and custom dialect enums" }
        ];
      }
    }

    if (suggestionAlgo === "markets") {
      return [
        { label: "When does NYSE open?", query: "When does NYSE open?" },
        { label: "Which markets are open now?", query: "Which markets are open now?" },
        { label: "Trading hours in Japan", query: "Trading hours in Japan" },
        { label: "Settlement cycle on the LSE", query: "Settlement cycle on the LSE" }
      ];
    }

    if (suggestionAlgo === "flow") {
      return [
        { label: "Explain Logon Gap Recovery", query: "explain logon gap recovery flow" },
        { label: "Sequence Reset (35=4) Rules", query: "when should sequence reset (35=4) be sent?" },
        { label: "Order Cancel/Replace Cycle", query: "explain cancel and replace message flow 35=G" },
        { label: "PossDupFlag (43) Usage", query: "explain duplicate message delivery rules for Tag 43" },
        { label: "Heartbeat timer sync", query: "explain heartbeat timing rules (tag 108)" }
      ];
    }

    // Default 'history' based recommendation algorithm
    const recentQueries = messages
      .filter(m => m.role === "user")
      .map(m => m.text)
      .slice(-3)
      .join(" ");

    const tagMatches = recentQueries.match(/\b\d+\b/g) || [];
    const uniqueTags = Array.from(new Set(tagMatches)).slice(0, 3);
    const hasLogon = /logon|session|heartbeat/i.test(recentQueries);
    const hasOrder = /order|buy|sell|qty|price/i.test(recentQueries);
    const hasReject = /reject|error|fail|invalid/i.test(recentQueries);

    const historySuggestions = [];
    uniqueTags.forEach(tag => {
      historySuggestions.push({
        label: `Allowed values for Tag ${tag}`,
        query: `what are the allowed enum values for tag ${tag}?`
      });
      historySuggestions.push({
        label: `Is Tag ${tag} required?`,
        query: `when is tag ${tag} required in a message?`
      });
    });

    if (hasLogon) {
      historySuggestions.push({ label: "Explain Session Reset", query: "session sequence reset logon rules" });
      historySuggestions.push({ label: "Heartbeat (35=0) intervals", query: "heartbeat intervals and test requests" });
    }
    if (hasOrder) {
      historySuggestions.push({ label: "Required tags for New Order", query: "what tags are mandatory in a New Order Single 35=D?" });
      historySuggestions.push({ label: "Explain ExecType (150) vs OrdStatus (39)", query: "exectype 150 vs ordstatus 39 difference" });
    }
    if (hasReject) {
      historySuggestions.push({ label: "Decode Session Reject (373)", query: "session reject reason codes mapping" });
      historySuggestions.push({ label: "Decode Exec Reject (103)", query: "execution reject reason codes 103 lookup" });
    }

    if (historySuggestions.length < 3) {
      return [
        { label: "Explain Logon Flow", query: "logon flow" },
        { label: "How is Checksum calculated?", query: "checksum calculation" },
        { label: "Decode Tag 39 (OrdStatus)", query: "39" },
        { label: "Analyze New Order Single", query: "8=FIX.4.2|9=68|35=D|49=CLIENT|56=BROKER|34=1|11=ORD1|55=AAPL|54=1|38=100|44=175.00|10=251|" }
      ];
    }
    return historySuggestions.slice(0, 4);
  };
  const [showSidebar, setShowSidebar] = useState(false);
  const [modelDetails, setModelDetails] = useState(null);
  const [marketContext, setMarketContext] = useState(null);

  // Sync workspace session context (e.g. from Global Market Hours)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const checkContext = () => {
      const session = getWorkspaceSession();
      if (session && session.source === 'Global Market Hours') {
        setMarketContext(session.rawText);
      }
    };
    checkContext();
    window.addEventListener('fixify-workspace-update', checkContext);
    return () => window.removeEventListener('fixify-workspace-update', checkContext);
  }, []);

  // Load state on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedMsgs = localStorage.getItem('fixify-interpreter-messages');
    if (savedMsgs) {
      try {
        setMessages(JSON.parse(savedMsgs));
      } catch (e) {
        console.error("Failed to parse saved interpreter messages", e);
      }
    }
    setIsLoaded(true);
  }, []);

  // Save state on change
  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    try {
      localStorage.setItem('fixify-interpreter-messages', JSON.stringify(messages));
    } catch (e) {
      console.warn("Could not save interpreter messages", e);
    }
  }, [messages, isLoaded]);

  useEffect(() => {
    const list = chatEndRef.current?.parentElement; // only the list, not the page
    list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [messages]);

  // Ping API to check connection status
  useEffect(() => {
    async function ping() {
      try {
        const savedKey = localStorage.getItem('fixify-gemini-key') || "";
        const res = await fetch("/interpreter/api/query", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-gemini-key": savedKey },
          body: JSON.stringify({ query: "8=FIX.4.2|9=5|35=0|10=123|" }),
        });
        const data = await res.json();
        if (data.hfConnected !== undefined) setHfConnected(data.hfConnected);
      } catch {
        setHfConnected(false);
      }
    }
    ping();
  }, []);

  const renderTextWithGradients = (text, keyPrefix) => {
    if (!text) return null;
    const regex = /\b(aura|gemini)\b/gi;
    const parts = [];
    let match;
    let lastIndex = 0;
    let idx = 0;
    
    while ((match = regex.exec(text)) !== null) {
      const matchIndex = match.index;
      const matchedWord = match[1];
      const origWord = text.substring(matchIndex, matchIndex + matchedWord.length);
      
      if (matchIndex > lastIndex) {
        parts.push(<span key={`${keyPrefix}-txt-${idx}`}>{text.substring(lastIndex, matchIndex)}</span>);
        idx++;
      }
      
      if (matchedWord.toLowerCase() === "aura") {
        parts.push(
          <span 
            key={`${keyPrefix}-aura-${idx}`} 
            onClick={() => setModelDetails('aura')}
            className="font-extrabold bg-gradient-to-r from-[var(--foreground)] via-[var(--foreground)] to-[var(--text-muted)] bg-clip-text text-transparent inline-block cursor-pointer hover:opacity-80 transition-all duration-200 active:scale-95 select-none animate-gradient-text"
            title="Click to view AURA details"
          >
            {origWord}
          </span>
        );
      } else {
        parts.push(
          <span 
            key={`${keyPrefix}-gemini-${idx}`} 
            onClick={() => setModelDetails('gemini')}
            className="font-extrabold bg-gradient-to-r from-[var(--foreground)] via-[var(--foreground)] to-[var(--text-muted)] bg-clip-text text-transparent inline-block cursor-pointer hover:opacity-80 transition-all duration-200 active:scale-95 select-none animate-gradient-text"
            title="Click to view Gemini details"
          >
            {origWord}
          </span>
        );
      }
      
      idx++;
      lastIndex = regex.lastIndex;
    }
    
    if (lastIndex < text.length) {
      parts.push(<span key={`${keyPrefix}-txt-end`}>{text.substring(lastIndex)}</span>);
    }
    
    return parts;
  };

  // Format bot response text containing Markdown highlights synchronously
  const formatBotResponse = (text) => {
    if (!text) return null;
    const lines = text.split("\n");
    const elements = [];
    let inCodeBlock = false;
    let codeBlockLines = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      if (line.startsWith("```")) {
        if (inCodeBlock) {
          const codeText = codeBlockLines.join("\n");
          const isFix = /^8=FIX\./i.test(codeText.trim()) || codeText.includes('\x01') || codeText.includes('\u0001') || (codeText.includes('|') && codeText.includes('8=FIX'));
          elements.push(
            isFix ? (
              <div key={`codeblock-${i}`} className="my-2 p-3.5 rounded-xl border select-all" style={{ background: 'var(--background)', borderColor: 'var(--border)' }}>
                <div className="text-xs font-bold text-[var(--text-muted)] mb-2 ">FIX Message (SOH Visualizer)</div>
                <SohVisualizer content={codeText} />
              </div>
            ) : (
              <pre
                key={`codeblock-${i}`}
                className="p-3 rounded-xl font-mono text-xs leading-relaxed my-2 overflow-x-auto select-all cursor-pointer hover:bg-[var(--card-hover)]"
                style={{ background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--primary)' }}
                title="Click to copy raw code"
                onClick={() => {
                  navigator.clipboard.writeText(codeText);
                }}
              >
                <code>{codeText}</code>
              </pre>
            )
          );
          codeBlockLines = [];
          inCodeBlock = false;
        } else {
          inCodeBlock = true;
        }
        continue;
      }

      if (inCodeBlock) {
        codeBlockLines.push(line);
        continue;
      }

      let content = line;
      let isHeader = false;
      let headerLevel = 0;
      let isBullet = false;

      // Extract markdown headers
      if (line.startsWith("### ")) {
        content = line.substring(4);
        isHeader = true;
        headerLevel = 3;
      } else if (line.startsWith("## ")) {
        content = line.substring(3);
        isHeader = true;
        headerLevel = 2;
      } else if (line.startsWith("# ")) {
        content = line.substring(2);
        isHeader = true;
        headerLevel = 1;
      } else if (line.startsWith("- ")) {
        content = line.substring(2);
        isBullet = true;
      }

      // Regex parse bold **text** or __text__, code `text`, and italic *text*
      const parts = [];
      const regex = /(\*\*.*?\*\*|__.*?__|`.*?`|\*.*?\*)/g;
      let match;
      let lastIndex = 0;
      let partIdx = 0;

      while ((match = regex.exec(content)) !== null) {
        const matchIndex = match.index;
        const matchText = match[0];

        if (matchIndex > lastIndex) {
          parts.push(<span key={`txt-${i}-${partIdx}`}>{renderTextWithGradients(content.substring(lastIndex, matchIndex), `l${i}-p${partIdx}`)}</span>);
          partIdx++;
        }

        if ((matchText.startsWith("**") && matchText.endsWith("**")) || (matchText.startsWith("__") && matchText.endsWith("__"))) {
          parts.push(
            <strong key={`bold-${i}-${partIdx}`} style={{ color: 'var(--primary)' }} className="font-extrabold">
              {renderTextWithGradients(matchText.slice(2, -2), `bold-${i}-${partIdx}`)}
            </strong>
          );
        } else if (matchText.startsWith("`") && matchText.endsWith("`")) {
          parts.push(
            <code
              key={`code-${i}-${partIdx}`}
              className="px-1.5 py-0.5 rounded text-xs font-mono font-bold"
              style={{ background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--primary)' }}
            >
              {matchText.slice(1, -1)}
            </code>
          );
        } else if (matchText.startsWith("*") && matchText.endsWith("*")) {
          parts.push(
            <em key={`italic-${i}-${partIdx}`} className="italic text-[var(--text-muted)] font-medium">
              {renderTextWithGradients(matchText.slice(1, -1), `italic-${i}-${partIdx}`)}
            </em>
          );
        }
        partIdx++;
        lastIndex = regex.lastIndex;
      }

      if (lastIndex < content.length) {
        parts.push(<span key={`txt-end-${i}`}>{renderTextWithGradients(content.substring(lastIndex), `l${i}-end`)}</span>);
      }

      const key = `line-${i}`;

      if (isHeader) {
        if (headerLevel === 1) elements.push(<h1 key={key} className="text-sm font-extrabold mt-4 mb-2 ">{parts}</h1>);
        else if (headerLevel === 2) elements.push(<h2 key={key} className="text-xs font-bold mt-3 mb-1.5">{parts}</h2>);
        else elements.push(<h3 key={key} className="text-xs font-semibold mt-2 mb-1" style={{ color: 'var(--foreground)' }}>{parts}</h3>);
      } else if (isBullet) {
        elements.push(
          <div key={key} className="flex items-start gap-1.5 pl-2.5 my-1.5">
            <span style={{ color: 'var(--primary)' }} className="select-none mt-1 text-xs">•</span>
            <span className="flex-1 leading-relaxed text-xs">{parts}</span>
          </div>
        );
      } else {
        elements.push(
          <div key={key} className={line.trim() === "" ? "h-2" : "min-h-[14px] text-xs leading-relaxed"}>
            {parts}
          </div>
        );
      }
    }

    if (inCodeBlock && codeBlockLines.length > 0) {
      const codeText = codeBlockLines.join("\n");
      elements.push(
        <pre
          key="codeblock-unclosed"
          className="p-3 rounded-xl font-mono text-xs leading-relaxed my-2 overflow-x-auto select-all cursor-pointer hover:bg-[var(--card-hover)]"
          style={{ background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--primary)' }}
          title="Click to copy raw code"
          onClick={() => {
            navigator.clipboard.writeText(codeText);
          }}
        >
          <code>{codeText}</code>
        </pre>
      );
    }

    return elements;
  };

  const handleNewChat = () => {
    setMessages([
      {
        role: "bot",
        text: "Console cleared. Input a raw FIX message to analyze, or ask an integration question."
      }
    ]);
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      // Ctrl+F or Ctrl+I to focus input
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'i')) {
        e.preventDefault();
        if (chatInputRef.current) {
          chatInputRef.current.focus();
          chatInputRef.current.select();
        }
      }
      // Escape to clear search and blur
      if (e.key === 'Escape') {
        if (document.activeElement === chatInputRef.current) {
          e.preventDefault();
          setInput("");
          chatInputRef.current.blur();
        }
      }
      // Ctrl+L or Cmd+K to clear chat
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'l' || e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        handleNewChat();
      }
    };
    
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Auto-grow textarea height as user types or pastes
  useEffect(() => {
    if (chatInputRef.current) {
      chatInputRef.current.style.height = "auto";
      chatInputRef.current.style.height = `${Math.min(160, chatInputRef.current.scrollHeight)}px`;
    }
  }, [input]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!input.trim()) return;
    const userQuery = input.trim();
    await sendQuery(userQuery);
  };

  const sendQuery = async (queryText) => {
    let localValidation = null;
    if (/^8=FIX\./.test(queryText)) {
      localValidation = validateFIXMessage(queryText);
    }

    // Set message validation ONLY on the bot response to avoid duplication in user bubble
    const newMessages = [...messages, { role: "user", text: queryText }];
    setMessages(newMessages);
    setInput("");
    setLoading(true);

    try {
      // Questions about the loaded log are answered here in the browser. The log is not sent.
      if (!localValidation && mayBeAboutLog(queryText)) {
        const log = await loadSharedLog();
        const own = answerFromLog(queryText, log.text);
        if (own) {
          const note = log.text && log.incomplete.length ? '\n\n*Only part of this log was saved, so the counts can be too low.*' : '';
          setMessages([...newMessages, { role: "bot", text: own.answer + note, related: own.related, local: true }]);
          return;
        }
      }

      const savedKey = localStorage.getItem('fixify-gemini-key') || "";
      const customDialectRaw = localStorage.getItem('fixify-custom-dialect');
      const customDialect = customDialectRaw ? JSON.parse(customDialectRaw) : null;

      const res = await fetch("/interpreter/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-gemini-key": savedKey },
        body: JSON.stringify({
          query: queryText,
          customDialect,
          // Earlier turns give a follow-up its meaning. Turns about the loaded log stay out.
          history: messages.filter((m, i) => i > 0 && !m.local && !(m.role === "user" && messages[i + 1]?.local)).slice(-6).map(({ role, text }) => ({ role, text: String(text).slice(0, 2000) })),
        }),
      });
      const data = await res.json();
      setMessages([...newMessages, {
        role: "bot",
        text: data.answer || data.error,
        table: data.table || null,
        related: Array.isArray(data.related) ? data.related : [],
        validation: localValidation // Diagnostics card rendered under bot response bubble only
      }]);
      if (data.hfConnected !== undefined) setHfConnected(data.hfConnected);
    } catch (err) {
      setMessages([...newMessages, { role: "bot", text: "Inference Error: " + err.message }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Workspace
      id="interpreter"
      icon={Brain} title="FIXi Interpreter" description="AI-powered FIX protocol diagnostics engine and dictionary lookup."
      actions={<>
{/* Status bar */}
        <div
          className="flex items-center gap-3 px-3 py-1.5 rounded-lg text-xs font-mono select-none"
          style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        >
          <div className="flex items-center gap-1.5">
            {hfConnected ? (
              <Wifi className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            )}
            <span style={{ color: hfConnected ? 'var(--primary)' : 'var(--text-muted)' }}>
              Answers: {hfConnected ? 'Gemini' : 'AURA'}
            </span>
          </div>
          <span style={{ color: 'var(--border)' }}>|</span>
          <button
            onClick={handleNewChat}
            className="flex items-center gap-1 hover:text-[var(--foreground)] text-[var(--text-muted)] transition-colors"
          >
            <PlusCircle className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} />
            <span>Clear Chat</span>
          </button>
        </div>
      </>}
      right={showSidebar && (
              <div
                className="space-y-4"
                style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-muted)]">
                    <Sparkles className="h-4 w-4 text-[var(--primary)]" />
                    <span>Prompt Assistant</span>
                  </div>
                  <button 
                    type="button" 
                    onClick={() => setShowSidebar(false)}
                    className="fx-icon-btn"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Recommendation Engine Algorithm Selector */}
                <div className="space-y-1.5">
                  <span className="fx-section-label">Engine Algorithm:</span>
                  <div className="flex items-center gap-1 bg-[var(--background)] p-1 rounded-lg border border-[var(--border)]" style={{ borderColor: 'var(--border)' }}>
                    {['history', 'markets', 'dialect', 'flow'].map((algo) => (
                      <button
                        key={algo}
                        type="button"
                        onClick={() => setSuggestionAlgo(algo)}
                        className={`flex-1 py-1 text-xs font-bold rounded transition-all ${
 suggestionAlgo === algo 
 ? 'bg-[var(--primary)] text-[var(--background)] font-extrabold shadow-sm' 
 : 'text-[var(--text-muted)] hover:text-[var(--foreground)] hover:bg-[var(--card-hover)]'
 }`}
                      >
                        {algo}
                      </button>
                    ))}
                  </div>
                </div>

                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Recommended diagnostic lookups computed dynamically based on the active engine selection:
                </p>

                <div className="flex flex-col gap-2.5 pt-1">
                  {getDynamicSuggestions().map((s, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setInput(s.query);
                        sendQuery(s.query);
                        if (window.innerWidth < 1024) setShowSidebar(false); // Close mobile drawer on select
                      }}
                      disabled={loading}
                      className="text-left p-3 rounded-xl border transition-all text-xs font-mono hover:-translate-y-0.5 group flex items-start justify-between gap-2"
                      style={{ background: 'var(--background)', borderColor: 'var(--border)' }}
                      onMouseEnter={e => {
                        e.currentTarget.style.borderColor = 'var(--primary-border)';
                        e.currentTarget.style.background = 'var(--card-hover)';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.borderColor = 'var(--border)';
                        e.currentTarget.style.background = 'var(--background)';
                      }}
                    >
                      <span className="text-[var(--foreground)] leading-relaxed">{s.label}</span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-40 group-hover:opacity-100 transition-opacity mt-0.5" style={{ color: 'var(--primary)' }} />
                    </button>
                  ))}
                </div>
              </div>
      )}
      rightTitle={null}
      onCloseRight={() => setShowSidebar(false)}
      flush
    >

      {/* Main chat window container */}
      <div className="flex min-h-[60vh] flex-1 flex-col lg:min-h-0">
        
        {/* Chat stream area */}
        <div className="flex-1 flex flex-col min-h-0 space-y-2">
          {/* Market Hours Synced Context Banner */}
          {marketContext && (
            <div className="flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-mono bg-ok/10 border border-ok/20 text-ok">
              <div className="flex items-center gap-2 truncate">
                <Globe2 className="h-4 w-4 shrink-0 text-ok animate-pulse" />
                <span className="truncate">Market Session Context Synced</span>
              </div>
              <button
                onClick={() => setInput("Explain current global market hours impact on FIX order routing and execution latency")}
                className="text-xs font-bold underline hover:text-ok ml-2 shrink-0"
              >
                Analyze Market Impact
              </button>
            </div>
          )}

          <div
            className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0"
          >
            {messages.map((msg, idx) => {
              const isUser = msg.role === "user";
              return (
                <div key={idx} className={`flex items-start gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
                  {/* Avatar */}
                  <div
                    className="h-8 w-8 rounded-full flex items-center justify-center shrink-0 select-none"
                    style={{
                      background: isUser
                        ? 'var(--action)'
                        : 'var(--primary)',
                      color: isUser ? 'var(--on-action)' : 'var(--background)',
                      boxShadow: isUser
                        ? '0 0 0 2px var(--primary-faint)'
                        : '0 0 0 2px var(--primary-faint)',
                    }}
                  >
                    {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                  </div>

                  {/* Bubble */}
                  <div
                    className="max-w-[85vw] sm:max-w-xl md:max-w-2xl space-y-3"
                    style={{
                      background: isUser
                        ? 'var(--primary-faint)'
                        : 'var(--background)',
                      border: `1px solid ${isUser ? 'var(--primary-border)' : 'var(--border)'}`,
                      borderRadius: isUser ? '1rem 0.25rem 1rem 1rem' : '0.25rem 1rem 1rem 1rem',
                      padding: '0.875rem 1.25rem',
                    }}
                  >
                    {isUser ? (
                      (/^8=FIX\./i.test(msg.text.trim()) || msg.text.includes('\x01') || msg.text.includes('\u0001') || (msg.text.includes('|') && msg.text.includes('8=FIX'))) ? (
                        <div className="space-y-1.5 select-all">
                          <div className="text-xs font-bold text-[var(--primary)] mb-1 ">Pasted FIX Message:</div>
                          <SohVisualizer content={msg.text} />
                        </div>
                      ) : (
                        <p className="text-xs leading-relaxed font-mono whitespace-pre-wrap break-all text-[var(--foreground)]">
                          {msg.text}
                        </p>
                      )
                    ) : (
                      <div className="space-y-1 break-words text-[var(--foreground)]">
                        {formatBotResponse(msg.text)}
                      </div>
                    )}                    {/* Validation Card (rendered ONLY in bot response if present) */}
                    {!isUser && msg.validation && (
                      <div
                        className="p-4 rounded-xl space-y-2 text-xs font-mono mt-2"
                        style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
                      >
                        <div
                          className="flex items-center justify-between pb-1.5"
                          style={{ borderBottom: '1px solid var(--border)' }}
                        >
                          <span className="fx-section-label flex items-center gap-1">
                            <Terminal className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} />
                            Parser Engine Diagnostics
                          </span>
                          {msg.validation.isValid
                            ? <span className="badge-success">Valid</span>
                            : <span className="badge-danger">Error</span>}
                        </div>

                        {msg.validation.errors.length > 0 ? (
                          <div className="space-y-1" style={{ color: 'var(--bad)' }}>
                            {msg.validation.errors.map((err, i) => (
                              <div key={i} className="flex items-start gap-1.5">
                                <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                                <span>{err}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5" style={{ color: 'var(--primary)' }}>
                            <CheckCircle className="h-3.5 w-3.5" />
                            <span>All checksums, body length, and header constraints verified.</span>
                          </div>
                        )}
                      </div>
                    )}

                    {!isUser && idx === messages.length - 1 && !loading && msg.related?.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1" aria-label="Related questions">
                        {msg.related.slice(0, 3).map((question) => (
                          <button key={question} type="button" onClick={() => sendQuery(question)} className="cursor-pointer rounded-full border border-[var(--border)] px-3 py-1 text-left text-xs text-[var(--text-muted)] hover:border-[var(--primary-border)] hover:text-[var(--foreground)]">{question}</button>
                        ))}
                      </div>
                    )}

                    {/* Tag Breakdown Table */}
                    {!isUser && msg.table && (
                      <div className="overflow-x-auto rounded-xl mt-3" style={{ border: '1px solid var(--border)' }}>
                        <table className="fx-table fx-table-compact min-w-[480px]">
                          <thead>
                            <tr>
                              {['Tag', 'Field Name', 'Value', 'Mapped Meaning'].map(h => (
                                <th key={h}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {msg.table.map(([tag, value, tagName, mappedValue], i) => (
                              <tr 
                                key={i} 
                                onClick={() => {
                                  setActiveTag(tag);
                                  const tag8Row = msg.table.find(r => String(r[0]) === "8");
                                  setActiveVersion(tag8Row ? tag8Row[1] : "FIX.4.4");
                                }}
                                style={{ borderBottom: '1px solid var(--border-subtle)', cursor: 'pointer' }}
                                className="hover:bg-[var(--card-hover)] "
                              >
                                <td className="font-bold" style={{ color: 'var(--primary)' }}>{tag}</td>
                                <td style={{ color: 'var(--text-muted)' }}>{tagName}</td>
                                <td className="font-semibold" style={{ color: 'var(--foreground)' }}>{value}</td>
                                <td style={{ color: 'var(--foreground)' }}>{mappedValue}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {messages.length === 1 && !loading && (
              <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:ml-10 lg:max-w-3xl">
                {STARTERS.map(({ icon: Icon, title, query }) => (
                  <button key={title} type="button" onClick={() => setInput(query)} className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--border)] p-4 text-left hover:bg-[var(--card-hover)]">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-faint)]"><Icon className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" /></span>
                    <span className="min-w-0"><span className="block text-sm font-semibold">{title}</span><span className="mt-0.5 block break-words text-xs text-[var(--text-muted)]">{query}</span></span>
                  </button>
                ))}
              </div>
            )}

            {loading && (
              <div className="flex items-start gap-2.5">
                <div
                  className="h-8 w-8 rounded-full flex items-center justify-center shrink-0"
                  style={{ background: 'var(--primary)', color: 'var(--background)' }}
                >
                  <Bot className="h-4 w-4" />
                </div>
                <div
                  className="flex items-center gap-2 px-4 py-3 text-xs font-mono"
                  style={{
                    background: 'var(--background)',
                    border: '1px solid var(--border)',
                    borderRadius: '1rem 1rem 1rem 0.25rem',
                    color: 'var(--text-muted)',
                  }}
                >
                  <Loader className="h-5 w-5 text-[var(--primary)]" />
                  <span>AURA is looking that up…</span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        </div>

      </div>

      {/* Input bar */}
      <form
        onSubmit={handleSubmit}
        className="flex shrink-0 items-center gap-2 border-t border-[var(--border)] bg-[var(--card)] p-3"
      >
        <button
          type="button"
          onClick={() => setShowSidebar(!showSidebar)}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-mono transition-all border shrink-0 ${
 showSidebar
 ? 'bg-[var(--primary)] border-[var(--primary-border)] text-[var(--background)] font-bold shadow-md'
 : 'hover:bg-[var(--card-hover)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--foreground)]'
 }`}
          style={{
            borderColor: showSidebar ? 'transparent' : 'var(--border)',
            background: showSidebar ? 'var(--primary)' : 'var(--background)'
          }}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
        </button>
        <textarea
          ref={chatInputRef}
          rows={1}
          className="flex-1 py-2.5 px-3 rounded-xl text-xs font-mono min-w-0 resize-none overflow-y-auto"
          style={{
            background: 'var(--background)',
            border: '1px solid var(--border)',
            color: 'var(--foreground)',
            outline: 'none',
            minHeight: '38px',
            height: '38px',
          }}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about FIX, paste a message, or ask about your loaded log"
          disabled={loading}
          onFocus={e => e.target.style.borderColor = 'var(--primary)'}
          onBlur={e => e.target.style.borderColor = 'var(--border)'}
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="fx-btn-primary shrink-0"
        >
          <Send className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>

      {/* Shared Tag Details Modal */}
      {activeTag && (
        <TagDetailsModal
          tag={activeTag}
          version={activeVersion}
          isOpen={!!activeTag}
          onClose={() => setActiveTag(null)}
          onTagSelect={setActiveTag}
        />
      )}

      {/* Model Details Modal */}
      {modelDetails && (
        <Overlay onClose={() => setModelDetails(null)} className="bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 select-text">
          <div 
            className="fx-dialog max-w-md"
            onClick={(e) => e.stopPropagation()}
            style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
          >
            {/* Header */}
            <div
              className="px-4 py-4 flex justify-between items-start gap-4 shrink-0"
              style={{ borderBottom: '1px solid var(--border)', background: 'var(--background)' }}
            >
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 shadow-sm overflow-hidden bg-[var(--background)]" style={{ borderColor: 'var(--border)' }}>
                  <img 
                    src={modelDetails === 'aura' ? "/aura_logo_icon.png" : "/gemini_logo.jpeg"} 
                    alt={modelDetails === 'aura' ? "AURA Logo" : "Gemini Logo"} 
                    className="h-full w-full object-cover" 
                  />
                </div>
                <div className="space-y-0.5">
                  <h3 className={`text-sm font-extrabold bg-gradient-to-r bg-clip-text text-transparent font-sans ${modelDetails === 'aura' ? 'from-[var(--foreground)] via-[var(--foreground)] to-[var(--text-muted)]' : 'from-[var(--foreground)] via-[var(--foreground)] to-[var(--text-muted)]'}`}>
                    {modelDetails === 'aura' ? "AURA" : "Gemini 2.5 Flash"}
                  </h3>
                  <p className="text-xs leading-none" style={{ color: 'var(--text-muted)' }}>
                    {modelDetails === 'aura' ? "AUgmented Response Agent (Offline)" : "Google LLM Assistant (Online)"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setModelDetails(null)}
                className="fx-icon-btn mt-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-4 overflow-y-auto flex-1 space-y-4 text-xs">
              {modelDetails === 'aura' ? (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold" style={{ color: 'var(--foreground)' }}>Role & Architecture</h4>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      AURA answers from FIXify&apos;s own FIX dictionaries and written notes, without an outside AI service. Your question goes to the FIXify server you are using. Questions about your loaded log are answered in this browser.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold" style={{ color: 'var(--foreground)' }}>Capabilities</h4>
                    <ul className="list-disc pl-4 text-xs space-y-1.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      <li><strong>Specs Dictionary</strong>: Dynamically maps message schemas, fields, and types for FIX 4.0, 4.2, 4.4, 5.0, and FIXT 1.1 protocol specifications.</li>
                      <li><strong>Flow Rulebooks</strong>: Pre-compiled validation constraints for key administrative and execution flows (Logon, Cancel, Replace, New Order).</li>
                      <li><strong>Reject Diagnostics</strong>: Standard session rejection code lookups (Tags 373 & 103).</li>
                    </ul>
                  </div>

                  <div className="rounded-lg p-2.5 border" style={{ background: 'var(--primary-faint)', borderColor: 'var(--primary-border)' }}>
                    <p className="text-xs font-semibold flex items-center gap-1.5 text-warn">
                      <Zap className="h-3.5 w-3.5" /> No outside AI service
                    </p>
                    <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      Your loaded log is never sent. If you save a Gemini key in Settings, your questions and pasted messages go to Google instead.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold" style={{ color: 'var(--foreground)' }}>Role & Architecture</h4>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      Gemini 2.5 Flash is Google&apos;s high-speed multimodal reasoning model. It operates online, parsing large text streams to diagnose complex, multi-layered log traces.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold" style={{ color: 'var(--foreground)' }}>Capabilities</h4>
                    <ul className="list-disc pl-4 text-xs space-y-1.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      <li><strong>Natural Reasoning</strong>: Understands conversational queries, custom log files, and unstructured integration questions.</li>
                      <li><strong>Deep Conformance Audits</strong>: Explains advanced transaction flows, gaps in session logs, and custom dialect variations.</li>
                    </ul>
                  </div>

                  <div className="rounded-lg p-2.5 border" style={{ background: 'var(--primary-faint)', borderColor: 'var(--primary-border)' }}>
                    <p className="text-xs font-semibold flex items-center gap-1.5 text-[var(--primary)]">
                      <CloudLightning className="h-3.5 w-3.5" /> API Key Integration Required
                    </p>
                    <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      Requires a valid Gemini API key saved in settings or provided via request header.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div
              className="px-4 py-3.5 flex justify-end shrink-0"
              style={{ borderTop: '1px solid var(--border)', background: 'var(--background)' }}
            >
              <button 
                onClick={() => setModelDetails(null)}
                className="fx-btn-secondary font-sans font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </Overlay>
      )}
    </Workspace>
  );
}
