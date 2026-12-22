'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { BookOpen, Search, ChevronRight, HelpCircle, ArrowLeft, ArrowRight, ChevronsLeft, ChevronsRight, ChevronLeft, Upload } from 'lucide-react';
import TagDetailsModal from '@/components/TagDetailsModal';
import { getCustomDialect } from '@/lib/dialect';

import fix40 from '@/data/FIX/FIX40.json';
import fix41 from "@/data/FIX/FIX41.json";
import fix42 from '@/data/FIX/FIX42.json';
import fix43 from "@/data/FIX/FIX43.json";
import fix44 from '@/data/FIX/FIX44.json';
import fix50 from '@/data/FIX/FIX50.json';
import fixt11 from '@/data/FIX/FIXT11.json';

const DICT_VERSIONS = [
  { value: "FIX.4.0", label: "FIX 4.0", data: fix40 },
  { value: "FIX.4.1", label: "FIX 4.1", data: fix41 },
  { value: "FIX.4.2", label: "FIX 4.2", data: fix42 },
  { value: "FIX.4.3", label: "FIX 4.3", data: fix43 },
  { value: "FIX.4.4", label: "FIX 4.4", data: fix44 },
  { value: "FIX.5.0", label: "FIX 5.0", data: fix50 },
  { value: "FIXT.1.1", label: "FIXT 1.1", data: fixt11 },
];

// Tag numbers shown for each quick-filter category (static, so defined once outside the component).
const CATEGORY_TAG_MAP = {
  header: [8, 9, 10, 34, 49, 56, 52, 115, 128, 50, 57],
  session: [35, 98, 108, 141, 7, 16, 123, 36, 112, 2],
  orders: [11, 41, 55, 54, 38, 40, 44, 99, 59, 21, 15, 207],
  exec: [37, 17, 150, 39, 151, 14, 6, 103, 373, 198, 19],
  parties: [453, 448, 447, 452, 802, 803],
};

export default function FIXDictionaryPage() {
  const [selectedVersion, setSelectedVersion] = useState("FIX.4.4");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTag, setActiveTag] = useState(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const searchInputRef = useRef(null);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      // Ctrl+F or Cmd+F to focus search input
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (searchInputRef.current) {
          searchInputRef.current.focus();
          searchInputRef.current.select();
        }
      }
      // Escape to clear search and blur
      if (e.key === 'Escape') {
        if (document.activeElement === searchInputRef.current) {
          e.preventDefault();
          setSearchQuery("");
          searchInputRef.current.blur();
        }
      }
    };
    
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Custom dialect states
  const [customDialect, setCustomDialect] = useState(null);

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(60);

  // Load state on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    
    // Load custom dialect if any
    const custom = getCustomDialect();
    if (custom) {
      setCustomDialect(custom);
    }

    const savedVer = localStorage.getItem('fixify-dict-version');
    if (savedVer) {
      setSelectedVersion(savedVer);
    } else if (custom) {
      setSelectedVersion(custom.version);
    }

    const savedQuery = localStorage.getItem('fixify-dict-query');
    if (savedQuery) setSearchQuery(savedQuery);
    
    setIsLoaded(true);
  }, []);

  // Save state on change
  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    localStorage.setItem('fixify-dict-version', selectedVersion);
  }, [selectedVersion, isLoaded]);

  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    localStorage.setItem('fixify-dict-query', searchQuery);
  }, [searchQuery, isLoaded]);

  // Combine static and custom versions
  const versionsList = useMemo(() => {
    const list = [...DICT_VERSIONS];
    if (customDialect) {
      list.push({
        value: customDialect.version,
        label: `Custom Dialect (${customDialect.version})`,
        data: customDialect
      });
    }
    return list;
  }, [customDialect]);

  // Retrieve current version dictionary fields
  const currentDict = useMemo(() => {
    const v = versionsList.find(ver => ver.value === selectedVersion);
    return v ? v.data : fix44;
  }, [selectedVersion, versionsList]);

  // Reset page when filtering or version changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedVersion]);

  const [categoryFilter, setCategoryFilter] = useState("all");
  const [copiedTag, setCopiedTag] = useState(null);

  // Filter fields based on search query and category
  const filteredFields = useMemo(() => {
    const fields = currentDict.fields || [];
    const query = searchQuery.trim().toLowerCase();

    return fields.filter((f) => {
      // Category filter
      if (categoryFilter !== "all") {
        const tagNum = Number(f.tag);
        if (categoryFilter === "custom") {
          if (tagNum < 5000 && !f.isCustom) return false;
        } else {
          const allowed = CATEGORY_TAG_MAP[categoryFilter] || [];
          if (!allowed.includes(tagNum)) return false;
        }
      }

      if (!query) return true;

      const matchesQuery = (text, q) => {
        if (!text) return false;
        const normalizedText = String(text).toLowerCase().replace(/_/g, ' ');
        const normalizedQuery = String(q).toLowerCase().replace(/_/g, ' ');
        return normalizedText.includes(normalizedQuery);
      };

      if (
        f.tag.toString().includes(query) ||
        matchesQuery(f.name, query) ||
        matchesQuery(f.type, query)
      ) {
        return true;
      }

      if (Array.isArray(f.values)) {
        return f.values.some(
          (val) =>
            matchesQuery(val.enum, query) ||
            matchesQuery(val.description, query)
        );
      }

      return false;
    });
  }, [currentDict, searchQuery, categoryFilter]);

  const handleCopyTag = (e, tagNum) => {
    e.stopPropagation();
    navigator.clipboard.writeText(String(tagNum));
    setCopiedTag(tagNum);
    setTimeout(() => setCopiedTag(null), 1800);
  };

  const effectivePageSize = pageSize === "all" ? Math.max(1, filteredFields.length) : Number(pageSize);
  const totalPages = Math.ceil(filteredFields.length / effectivePageSize) || 1;

  // Paginate displayed fields
  const displayedFields = useMemo(() => {
    if (pageSize === "all") return filteredFields;
    const start = (currentPage - 1) * effectivePageSize;
    return filteredFields.slice(start, start + effectivePageSize);
  }, [filteredFields, currentPage, pageSize, effectivePageSize]);

  return (
    <div className="space-y-6 max-w-screen-2xl mx-auto">
      {/* Header */}
      <div className="fx-page-header flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5" style={{ color: 'var(--foreground)' }}>
            <div className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'var(--primary-faint)', border: '1px solid var(--primary-border)' }}>
              <BookOpen className="h-5 w-5" style={{ color: 'var(--primary)' }} />
            </div>
            <span>FIX Dictionary Explorer</span>
          </h1>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Lookup tag specifications, data types, usage notes, and allowed enum values across standard & custom dialects.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link href="/custom-dialect" className="fx-btn-secondary py-2 px-4 text-xs font-semibold flex items-center gap-2 cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>Manage Custom Dialect</span>
          </Link>
        </div>
      </div>

      {/* Toolbar Filter */}
      <div
        className="flex flex-col gap-3 p-4 rounded-xl items-stretch"
        style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
      >
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search by Tag ID (e.g. 35, 11), Field Name (e.g. ClOrdID), or Data Type..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-zinc-950/50 border border-zinc-800 focus:border-[var(--primary)] outline-none rounded-xl text-xs font-mono text-zinc-300 transition-colors"
              style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
            />
          </div>

          {/* Version dropdown */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[10px] font-bold font-mono text-zinc-500 uppercase tracking-wider shrink-0">FIX Version:</span>
            <select
              value={selectedVersion}
              onChange={(e) => setSelectedVersion(e.target.value)}
              className="px-3.5 py-2 border border-zinc-850 rounded-xl text-xs font-mono outline-none cursor-pointer text-zinc-350 focus:border-[var(--primary)]"
              style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
            >
              {versionsList.map((v) => (
                <option key={v.value} value={v.value}>{v.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Category Chips Filter */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-zinc-800/60 text-xs font-mono">
          {[
            { id: "all", label: "All Tags" },
            { id: "header", label: "Header / Trailer" },
            { id: "session", label: "Session" },
            { id: "orders", label: "Order Entry" },
            { id: "exec", label: "Execution Fills" },
            { id: "parties", label: "Parties" },
            { id: "custom", label: "Custom Dialect Tags" },
          ].map((cat) => (
            <button
              key={cat.id}
              onClick={() => setCategoryFilter(cat.id)}
              className={`px-2.5 py-1 rounded-lg transition-all text-[11px] font-semibold whitespace-nowrap border ${
                categoryFilter === cat.id
                  ? "bg-[var(--primary-faint)] text-[var(--primary)] border-[var(--primary-border)]"
                  : "bg-zinc-900/50 text-zinc-400 border-zinc-800 hover:text-zinc-200"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Stats indicators */}
      <div className="flex items-center justify-between text-xs font-mono px-1" style={{ color: 'var(--text-muted)' }}>
        <span>
          Showing {displayedFields.length} of {filteredFields.length} matching tags (Page {currentPage} of {totalPages})
        </span>
      </div>

      {/* Grid List with Improvised Cards */}
      {displayedFields.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {displayedFields.map((f) => {
            const hasEnums = f.values && f.values.length > 0;
            const isCopied = copiedTag === f.tag;
            return (
              <div
                key={f.tag}
                onClick={() => setActiveTag(f.tag)}
                className="p-4 rounded-xl cursor-pointer hover:-translate-y-1 transition-all flex flex-col justify-between group relative overflow-hidden"
                style={{
                  background: 'var(--card)',
                  border: '1px solid var(--border)',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--primary-border)';
                  e.currentTarget.style.background = 'var(--card-hover)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border)';
                  e.currentTarget.style.background = 'var(--card)';
                }}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-black px-2 py-0.5 rounded bg-zinc-900 text-[var(--primary)] border border-[var(--primary-border)] shadow-sm">
                        {f.tag}
                      </span>
                      <span className="font-bold text-xs truncate max-w-[130px]" style={{ color: 'var(--foreground)' }}>
                        {f.name}
                      </span>
                    </div>
                    <button
                      onClick={(e) => handleCopyTag(e, f.tag)}
                      className="p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400"
                      title="Copy Tag Number"
                    >
                      {isCopied ? <span className="text-[9px] font-mono text-emerald-400 font-bold">Copied!</span> : <span className="text-[10px] font-mono font-semibold">#{f.tag}</span>}
                    </button>
                  </div>

                  <div className="flex gap-1.5 items-center flex-wrap">
                    <span className="text-[9px] font-mono font-bold bg-zinc-900 border border-zinc-800 text-zinc-400 px-1.5 py-0.5 rounded uppercase">
                      {f.type || "String"}
                    </span>
                    {hasEnums && (
                      <span className="text-[9px] font-mono font-bold bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded border border-emerald-500/20 uppercase">
                        {f.values.length} Enums
                      </span>
                    )}
                    {Number(f.tag) >= 5000 && (
                      <span className="text-[9px] font-mono font-bold bg-purple-500/10 text-purple-400 px-1.5 py-0.5 rounded border border-purple-500/20 uppercase">
                        Custom
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 mt-2 border-t border-zinc-800/40 text-[10px] font-mono text-zinc-500">
                  <span>View Details & Schema</span>
                  <ChevronRight 
                    className="h-3.5 w-3.5 opacity-40 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
                    style={{ color: 'var(--primary)' }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div 
          className="py-16 text-center rounded-xl flex flex-col items-center justify-center gap-2 border border-dashed"
          style={{ borderColor: 'var(--border)', background: 'var(--card)' }}
        >
          <HelpCircle className="h-8 w-8 text-zinc-500" />
          <p className="text-sm font-semibold text-zinc-400">No tag definitions matched your query.</p>
          <button 
            onClick={() => setSearchQuery("")} 
            className="text-xs font-mono hover:underline mt-1"
            style={{ color: 'var(--primary)' }}
          >
            Clear Search Filter
          </button>
        </div>
      )}

      {/* Bottom Pagination & Page Size Controls */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-zinc-850 text-xs font-mono text-zinc-500">
        <div className="flex items-center gap-3">
          <span>
            Page {currentPage} of {totalPages}
          </span>

          {/* Page Size select moved to bottom */}
          <div className="flex items-center gap-1.5 pl-3 border-l border-zinc-800">
            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value === "all" ? "all" : Number(e.target.value))}
              className="px-2 py-1 border border-zinc-800 rounded-lg text-xs font-mono outline-none cursor-pointer text-zinc-300 bg-zinc-900 focus:border-[var(--primary)]"
            >
              <option value={30}>30</option>
              <option value={60}>60</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
              <option value="all">All ({filteredFields.length})</option>
            </select>
          </div>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(1)}
              disabled={currentPage === 1}
              className="hidden sm:inline-flex items-center justify-center p-2 rounded-lg border border-zinc-850 disabled:opacity-30 disabled:pointer-events-none hover:text-white transition-colors"
              style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
              title="First Page"
            >
              <ChevronsLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="p-2 rounded-lg border border-zinc-850 disabled:opacity-30 disabled:pointer-events-none hover:text-white transition-colors flex items-center justify-center"
              style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
              title="Previous Page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            
            {/* Page number indicators */}
            <div className="hidden sm:flex items-center gap-1 max-w-[200px] overflow-x-auto">
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(page => Math.abs(page - currentPage) <= 2 || page === 1 || page === totalPages)
                .map((page, idx, arr) => {
                  const isGap = idx > 0 && page - arr[idx - 1] > 1;
                  return (
                    <React.Fragment key={page}>
                      {isGap && <span className="px-1 text-zinc-650">...</span>}
                      <button
                        onClick={() => setCurrentPage(page)}
                        className={`px-2.5 py-1 rounded-md text-xs transition-all ${currentPage === page ? 'bg-[var(--primary)] text-[var(--background)] font-extrabold' : 'hover:bg-zinc-800 text-zinc-400'}`}
                      >
                        {page}
                      </button>
                    </React.Fragment>
                  );
                })}
            </div>

            <button
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              className="p-2 rounded-lg border border-zinc-850 disabled:opacity-30 disabled:pointer-events-none hover:text-white transition-colors flex items-center justify-center"
              style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
              title="Next Page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              onClick={() => setCurrentPage(totalPages)}
              disabled={currentPage === totalPages}
              className="hidden sm:inline-flex items-center justify-center p-2 rounded-lg border border-zinc-850 disabled:opacity-30 disabled:pointer-events-none hover:text-white transition-colors"
              style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
              title="Last Page"
            >
              <ChevronsRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Shared Tag Details Modal */}
      {activeTag && (
        <TagDetailsModal
          tag={activeTag}
          version={selectedVersion}
          isOpen={!!activeTag}
          onClose={() => setActiveTag(null)}
          onTagSelect={setActiveTag}
        />
      )}
    </div>
  );
}
