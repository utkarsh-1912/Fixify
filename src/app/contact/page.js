'use client';

import { useState } from 'react';
import {
  Mail,
  HelpCircle,
  Clock,
  Terminal,
  ShieldCheck,
  Copy,
  Check,
  Send,
  ChevronDown,
  ChevronUp,
  MessageCircle,
} from 'lucide-react';
import Link from "next/link";

export default function ContactPage() {
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [openFaq, setOpenFaq] = useState(null);
  
  // Interactive Inquiry Form State
  const [formCategory, setFormCategory] = useState('integration');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [formSent, setFormSent] = useState(false);

  const supportChannels = [
    {
      icon: Mail,
      title: "General support",
      badge: "General",
      desc: "For general questions and help with the tools or a FIX session log.",
      email: "support@fixify.4u",
      subject: "[FIXify Support Inquiry]"
    },
    {
      icon: Terminal,
      title: "Dialects and schemas",
      badge: "XML & Dialects",
      desc: "For custom QuickFIX XML dictionaries, wrong tag names and FIXatdl questions.",
      email: "schema@fixify.4u",
      subject: "[FIXify Custom Dialect Request]"
    },
    {
      icon: ShieldCheck,
      title: "Security",
      badge: "Audit & InfoSec",
      desc: "For security questions, reporting a vulnerability, or running FIXify on your own server.",
      email: "security@fixify.4u",
      subject: "[FIXify Security Verification]"
    }
  ];

  const faqs = [
    {
      q: "Are my uploaded FIX logs or messages sent to your support servers?",
      a: "No. Logs are analysed in your browser, and nothing is attached to a support message unless you add it. Mask a log with the Log Sanitizer before you send any of it."
    },
    {
      q: "How do I request support for a custom QuickFIX XML dialect?",
      a: "You can load custom tags directly using the Custom Dialect Manager tool (`/custom-dialect`). For complex broker specs, email your XML schema to schema@fixify.4u for validation."
    },
    {
      q: "Can FIXify be deployed on-premise in an air-gapped corporate environment?",
      a: "Yes. FIXify is a Node.js app that needs no database. Without internet access, the log tools, message tools and AURA answers work. Live market prices, Gemini and the Code Sandbox don’t, unless you host those services too."
    },
    {
      q: "What protocols and FIX versions are natively supported?",
      a: "The built-in dictionaries cover FIX 4.0, 4.1, 4.2, 4.3, 4.4, 5.0 and FIXT 1.1. For a venue’s own tags, upload its QuickFIX XML dictionary. The Binary Decoder reads SBE and FAST messages."
    }
  ];

  const handleCopyEmail = (emailStr) => {
    navigator.clipboard.writeText(emailStr);
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 2000);
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    setFormSent(true);
    const mailtoUrl = `mailto:support@fixify.4u?subject=${encodeURIComponent(`[${formCategory.toUpperCase()}] ${subject}`)}&body=${encodeURIComponent(message)}`;
    window.location.href = mailtoUrl;
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8">

      {/* ── Hero Banner ── */}
      <div 
        className="relative rounded-xl sm:rounded-3xl p-5 sm:p-8 md:p-10 overflow-hidden border shadow-2xl transition-all"
        style={{ 
          background: 'linear-gradient(135deg, var(--card) 0%, var(--primary-faint) 100%)',
          borderColor: 'var(--primary-border)' 
        }}
      >
        <div className="absolute top-0 right-0 h-64 w-64 bg-[var(--primary)] opacity-[0.06] rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-4 sm:space-y-5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full text-xs sm:text-xs font-mono font-semibold border"
               style={{ background: 'var(--card)', borderColor: 'var(--primary-border)', color: 'var(--primary)' }}>
            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Help and support</span>
          </div>

          <div className="space-y-2 max-w-3xl">
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight" style={{ color: 'var(--foreground)' }}>
              Contact <span style={{ color: 'var(--primary)' }}>FIXify</span>
            </h1>
            <p className="text-xs sm:text-sm md:text-base leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Ask about a tool, a custom dialect, security, or running FIXify yourself.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 text-xs sm:text-xs font-mono pt-1 sm:pt-2" style={{ color: 'var(--text-muted)' }}>
            <div className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[var(--primary)] shrink-0" />
              <span>Replies usually within 24 to 48 hours</span>
            </div>
            <span className="hidden sm:inline text-[var(--text-muted)]">•</span>
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-ok shrink-0" />
              <span>Logs are never attached automatically</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Support Channels Grid ── */}
      <div className="space-y-4 sm:space-y-6">
        <div>
          <h2 className="text-base font-semibold text-[var(--foreground)]">
            Email us
          </h2>
          <p className="text-xs sm:text-xs text-[var(--text-muted)] mt-0.5">
            Choose the address that fits your question.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-5">
          {supportChannels.map((ch, idx) => (
            <div
              key={idx}
              className="p-5 sm:p-6 rounded-xl border flex flex-col justify-between space-y-4 sm:space-y-5 transition-all hover:scale-[1.01] hover:shadow-xl group"
              style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
            >
              <div className="space-y-3 sm:space-y-4">
                <div className="flex items-center justify-between">
                  <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl flex items-center justify-center border group-hover:border-[var(--primary-border)] transition-colors"
                       style={{ background: 'var(--primary-faint)', borderColor: 'var(--border)' }}>
                    <ch.icon className="h-4.5 w-4.5 sm:h-5 sm:w-5" style={{ color: 'var(--primary)' }} />
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold "
                        style={{ background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                    {ch.badge}
                  </span>
                </div>

                <div className="space-y-1">
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--foreground)] group-hover:text-[var(--primary)] transition-colors">
                    {ch.title}
                  </h3>
                  <p className="text-xs sm:text-xs leading-relaxed text-[var(--text-muted)]">
                    {ch.desc}
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                <a
                  href={`mailto:${ch.email}?subject=${encodeURIComponent(ch.subject)}`}
                  className="w-full py-2 px-3 rounded-xl border text-center text-xs sm:text-xs font-mono font-semibold transition-all flex items-center justify-center gap-1.5 hover:bg-[var(--primary-faint)]"
                  style={{ borderColor: 'var(--border)', color: 'var(--primary)' }}
                >
                  <Send className="h-3.5 w-3.5" /> Send an email
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Consolidated Single Card: Write a message ── */}
      <div
        className="rounded-xl sm:rounded-3xl p-5 sm:p-8 border space-y-5 sm:space-y-6 shadow-xl"
        style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
      >
        {/* Card Header */}
        <div className="space-y-1 border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <h3 className="text-xs sm:text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
            <Send className="h-4 w-4 text-[var(--primary)] shrink-0" />
            Write a message
          </h3>
          <p className="text-xs sm:text-xs text-[var(--text-muted)]">
            Write your message here. It opens in your email app, ready to send.
          </p>
        </div>

        {/* Inquiry Form */}
        <form onSubmit={handleFormSubmit} className="space-y-4 sm:space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            <div className="space-y-1.5">
              <label className="text-xs sm:text-xs font-bold text-[var(--foreground)]">Topic</label>
              <select
                value={formCategory}
                onChange={e => setFormCategory(e.target.value)}
                className="fx-input w-full font-mono"
              >
                <option value="integration">Integration &amp; Log Onboarding</option>
                <option value="schema">Custom QuickFIX Dialect XML Request</option>
                <option value="security">Security &amp; Air-Gapped Deployment</option>
                <option value="feature">Feature Request &amp; Feedback</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs sm:text-xs font-bold text-[var(--foreground)]">Subject</label>
              <input
                type="text"
                required
                value={subject}
                onChange={e => setSubject(e.target.value)}
                placeholder="e.g. CME iLink3 Custom Tag 1028 Mapping Request"
                className="fx-input w-full font-mono"
               
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs sm:text-xs font-bold text-[var(--foreground)]">Message Details</label>
            <textarea
              rows={4}
              required
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="What do you need help with? Leave out real client data."
              className="fx-input w-full font-mono resize-none"
             
            />
          </div>

          <button
            type="submit"
            className="w-full fx-btn-primary py-2.5 sm:py-3 px-4 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-md hover:scale-[1.005] transition-all"
          >
            <Send className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Open in my email app
          </button>
        </form>

        {/* Card Footer: Primary Email & Operating Hours (Embedded in Single Card) */}
        <div className="pt-4 sm:pt-5 border-t grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="space-y-2 sm:space-y-2.5">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[var(--primary)] shrink-0" />
              <h4 className="text-xs sm:text-xs font-bold text-[var(--foreground)] ">Primary Support Email</h4>
            </div>
            <div className="p-3 sm:p-3.5 rounded-xl border flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3"
                 style={{ background: 'var(--background)', borderColor: 'var(--border)' }}>
              <span className="font-mono text-xs font-bold select-all text-[var(--primary)] truncate">support@fixify.4u</span>
              <button
                onClick={() => handleCopyEmail('support@fixify.4u')}
                className="fx-btn-secondary w-full sm:w-auto shrink-0"
              >
                {copiedEmail ? <Check className="h-3 w-3 text-ok" /> : <Copy className="h-3 w-3" />}
                {copiedEmail ? 'Copied!' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="space-y-1.5 sm:space-y-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[var(--primary)] shrink-0" />
              <h4 className="text-xs sm:text-xs font-bold text-[var(--foreground)] ">Operating Hours</h4>
            </div>
            <p className="text-xs sm:text-xs text-[var(--text-muted)] leading-relaxed">
              Support engineers monitor queues Monday through Friday during standard trading session hours (08:00 – 18:00 UTC). Emergency air-gapped deployment queries receive priority response.
            </p>
          </div>
        </div>
      </div>

      {/* ── FAQ Accordion Section ── */}
      <div className="space-y-4 sm:space-y-6">
        <div>
          <h2 className="text-base font-semibold text-[var(--foreground)]">
            Frequently Asked Questions
          </h2>
          <p className="text-xs sm:text-xs text-[var(--text-muted)] mt-0.5">
            Privacy, custom dialects and running FIXify yourself.
          </p>
        </div>

        <div className="space-y-2.5 sm:space-y-3">
          {faqs.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div 
                key={idx}
                className="rounded-xl border transition-all overflow-hidden"
                style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
              >
                <button
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full p-4 sm:p-5 text-left flex items-center justify-between gap-3 font-mono text-xs sm:text-xs font-bold cursor-pointer"
                  style={{ color: 'var(--foreground)' }}
                >
                  <span className="flex items-start sm:items-center gap-2">
                    <HelpCircle className="h-4 w-4 text-[var(--primary)] shrink-0 mt-0.5 sm:mt-0" />
                    <span>{faq.q}</span>
                  </span>
                  {isOpen ? <ChevronUp className="h-4 w-4 text-[var(--text-muted)] shrink-0" /> : <ChevronDown className="h-4 w-4 text-[var(--text-muted)] shrink-0" />}
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 sm:px-5 sm:pb-5 text-xs sm:text-xs leading-relaxed text-[var(--text-muted)] border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

    </div>
  );
}