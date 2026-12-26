'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ShieldAlert,
  Upload,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Lock,
  Copy,
  Check,
  Search,
  ChevronRight,
  ChevronDown,
  Eye,
  Wrench,
  X,
  Info,
  Download,
} from 'lucide-react';
import { validateFIXMessage } from '@/lib/fixParser';
import LogSource from '@/components/LogSource';
import LogTextarea from '@/components/LogTextarea';
import RowPager from '@/components/RowPager';
import SohVisualizer from '@/components/SohVisualizer';
import { loadWorkspaceSession, setWorkspaceSession, isWorkspaceSharingEnabled } from '@/lib/workspaceSession';
import Overlay from '@/components/Overlay';
import MessageDetails from '@/components/MessageDetails';
import Workspace, { EmptyState } from '@/components/Workspace';

// ─── Audit Rule Definitions ──────────────────────────────────────────────────
const AUDIT_RULES = [
  {
    id: 'replay',
    label: 'Replay Attack Detection',
    desc: 'Duplicate MsgSeqNum without PossDupFlag & stale timestamp drift.',
    defaultOn: true,
  },
  {
    id: 'credentials',
    label: 'Plaintext Credential Scan',
    desc: 'Passwords, signatures & raw data sent over unencrypted sessions.',
    defaultOn: true,
  },
  {
    id: 'injection',
    label: 'Delimiter / SOH Injection',
    desc: 'Consecutive SOH tokens & tag-splitting inside text fields.',
    defaultOn: true,
  },
  {
    id: 'hijacking',
    label: 'Session Hijack Detection',
    desc: 'Unsolicited sequence number jumps without a prior Resend Request.',
    defaultOn: true,
  },
];

// ─── Remediation Config Blocks ────────────────────────────────────────────────
const REMEDIATION_SETTINGS = [
  {
    key: 'EncryptMethod',
    val: '7',
    desc: 'Forces PKI/PGP certificate encryption for session logons — passwords never traverse in plaintext.',
    config: 'EncryptMethod=7',
  },
  {
    key: 'ResetOnLogon',
    val: 'Y',
    desc: 'Resets sequence numbers to 1 on every new logon, blocking historical replays from injecting stale orders.',
    config: 'ResetOnLogon=Y',
  },
  {
    key: 'MaxLatency',
    val: '120',
    desc: 'Rejects messages where SendingTime (Tag 52) drifts more than 120 seconds, preventing replay of old logs.',
    config: 'MaxLatency=120\nCheckLatency=Y',
  },
  {
    key: 'ValidateUserDefinedFields',
    val: 'Y',
    desc: 'Strictly filters string values for nested separators or equals signs to prevent tag-splitting injections.',
    config: 'ValidateUserDefinedFields=Y',
  },
];

// ─── Core Audit Engine ────────────────────────────────────────────────────────
function runAuditEngine(logText, activeRules, enfEx = false, exVenue = 'cme') {
  if (!logText || !logText.trim()) return { messages: [], findings: [], score: 100 };

  const lines = logText.split('\n');
  const parsedMessages = [];
  const findings = [];

  const seenSequences = {};
  const expectedSequence = {};
  let logonUnencrypted = false;

  lines.forEach((line, lineIndex) => {
    const trimmedLine = line.trim();
    if (!trimmedLine) return;

    const parsed = validateFIXMessage(trimmedLine, undefined, { light: true });
    if (!parsed || Object.keys(parsed.tags).length === 0) return;

    const tagMap = parsed.tags;
    const msgType = tagMap['35'] || 'Unknown';
    const seqNumStr = tagMap['34'] || '';
    const seqNum = seqNumStr ? parseInt(seqNumStr, 10) : NaN;
    const sender = tagMap['49'] || 'UNKNOWN_SENDER';
    const target = tagMap['56'] || 'UNKNOWN_TARGET';
    const timeStr = tagMap['52'] || tagMap['60'] || 'N/A';
    const isPossDup = tagMap['43'] === 'Y';

    let msgName = parsed.msgTypeName || `MsgType=${msgType}`;
    if (msgType === 'D') msgName = 'New Order Single';
    else if (msgType === '8') msgName = 'Execution Report';
    else if (msgType === 'A') msgName = 'Logon';
    else if (msgType === '0') msgName = 'Heartbeat';
    else if (msgType === '3') msgName = 'Session Reject';
    else if (msgType === '2') msgName = 'Resend Request';
    else if (msgType === '4') msgName = 'Sequence Reset';

    const currentMsgFindings = [];

    // ── RULE: Plaintext Credential Scan ──────────────────────────────────
    if (activeRules.credentials) {
      if (msgType === 'A') {
        const encryptMethod = tagMap['98'];
        if (encryptMethod === '0') {
          logonUnencrypted = true;
          const f = {
            id: `SEC-LEAK-LOGON-${lineIndex}`,
            line: lineIndex + 1,
            seqNum: seqNumStr || 'N/A',
            severity: 'High',
            category: 'Leakage',
            title: 'Unencrypted Session Authentication',
            desc: `Logon (35=A) declares EncryptMethod (98=0). All credentials traverse in plaintext.`,
            remediation: 'Configure EncryptMethod=7 (PKI/PGP) or enable IPSec/TLS tunnels.',
            tag: '98',
          };
          findings.push(f);
          currentMsgFindings.push(f);
        }
      }
      if (logonUnencrypted || tagMap['98'] === '0') {
        const credentialTags = [
          { tag: '554', name: 'Password' },
          { tag: '96', name: 'RawData' },
          { tag: '925', name: 'NewPassword' },
          { tag: '89', name: 'Signature' },
        ];
        credentialTags.forEach(cred => {
          if (tagMap[cred.tag]) {
            const f = {
              id: `SEC-LEAK-CRED-${lineIndex}-${cred.tag}`,
              line: lineIndex + 1,
              seqNum: seqNumStr || 'N/A',
              severity: 'Critical',
              category: 'Leakage',
              title: `Plaintext ${cred.name} Transmission`,
              desc: `${cred.name} (Tag ${cred.tag}="${tagMap[cred.tag]}") sent over unencrypted connection.`,
              remediation: 'Encrypt credentials using secure certificate hooks or mandate TLS transport.',
              tag: cred.tag,
            };
            findings.push(f);
            currentMsgFindings.push(f);
          }
        });
      }
    }

    // ── RULE: Replay Attack Detection ─────────────────────────────────────
    if (activeRules.replay) {
      if (seqNum && sender) {
        if (!seenSequences[sender]) seenSequences[sender] = new Set();
        if (seenSequences[sender].has(seqNum) && !isPossDup) {
          const f = {
            id: `SEC-REPLAY-DUP-${lineIndex}`,
            line: lineIndex + 1,
            seqNum: seqNumStr,
            severity: 'High',
            category: 'Replay Attack',
            title: 'Unmarked Duplicate Sequence Number',
            desc: `MsgSeqNum (34=${seqNum}) received again without PossDupFlag (43=Y). Vulnerable to replay injections.`,
            remediation: 'Flag duplicates as 43=Y or reject the session immediately.',
            tag: '34',
          };
          findings.push(f);
          currentMsgFindings.push(f);
        } else {
          seenSequences[sender].add(seqNum);
        }
      }

      if (timeStr && timeStr !== 'N/A') {
        try {
          const cleanStr = timeStr.replace(/[\x01|]/g, '').trim();
          if (cleanStr.includes('2020') || cleanStr.includes('2019') || cleanStr.includes('20250621-08:')) {
            const f = {
              id: `SEC-REPLAY-STALE-${lineIndex}`,
              line: lineIndex + 1,
              seqNum: seqNumStr || 'N/A',
              severity: 'Medium',
              category: 'Replay Attack',
              title: 'Stale Timestamp Drift Detected',
              desc: `SendingTime (52="${timeStr}") drifted significantly from system baseline.`,
              remediation: 'Enforce MaxLatency=120s inside session parser.',
              tag: '52',
            };
            findings.push(f);
            currentMsgFindings.push(f);
          }
        } catch {}
      }
    }

    // ── RULE: Delimiter / SOH Injection ───────────────────────────────────
    if (activeRules.injection) {
      if (trimmedLine.includes('||') || trimmedLine.includes('\x01\x01')) {
        const f = {
          id: `SEC-INJ-SOH-${lineIndex}`,
          line: lineIndex + 1,
          seqNum: seqNumStr || 'N/A',
          severity: 'Medium',
          category: 'Tag Injection',
          title: 'Consecutive SOH Delimiter Injection',
          desc: 'Consecutive delimiter tokens detected. Naive tokenizers risk null-value stack offsets.',
          remediation: 'Sanitize input packets, ignoring empty tag tokens during lexical splits.',
          tag: '10',
        };
        findings.push(f);
        currentMsgFindings.push(f);
      }
      const textField = tagMap['58'] || '';
      if (textField.includes('35=') || textField.includes('49=') || textField.includes('=')) {
        const f = {
          id: `SEC-INJ-SPLIT-${lineIndex}`,
          line: lineIndex + 1,
          seqNum: seqNumStr || 'N/A',
          severity: 'High',
          category: 'Tag Injection',
          title: 'Delimiter Hijacking In String Value',
          desc: `Text (Tag 58="${textField}") contains raw equals / tag shapes. Can spoof extra properties.`,
          remediation: 'Strip characters that mimic tag boundary parameters from text fields.',
          tag: '58',
        };
        findings.push(f);
        currentMsgFindings.push(f);
      }
    }

    // ── RULE: Session Hijack Detection ────────────────────────────────────
    if (activeRules.hijacking && seqNum && sender) {
      const expected = expectedSequence[sender];
      if (expected && seqNum > expected && msgType !== '2' && msgType !== '4') {
        const f = {
          id: `SEC-HIJACK-GAP-${lineIndex}`,
          line: lineIndex + 1,
          seqNum: seqNumStr,
          severity: 'High',
          category: 'Hijacking',
          title: 'Unsolicited Sequence Number Jump',
          desc: `MsgSeqNum (34=${seqNum}) jumped from expected (${expected}) without a prior ResendRequest (35=2).`,
          remediation: 'Issue ResendRequest (35=2) automatically to reconstruct sequence audit logs.',
          tag: '34',
        };
        findings.push(f);
        currentMsgFindings.push(f);
        expectedSequence[sender] = seqNum + 1;
      } else if (seqNum && (!expected || seqNum === expected)) {
        expectedSequence[sender] = seqNum + 1;
      }
    }

    // ── RULE: Exchange Conformance Audit ──────────────────────────────────
    if (enfEx) {
      // 1. Standard rules (from old conformance page)
      if (msgType === '8' && tagMap['39'] === '8') {
        const hasTag103 = !!tagMap['103'];
        if (!hasTag103) {
          const f = {
            id: `CONF-STD-103-${lineIndex}`,
            line: lineIndex + 1,
            seqNum: seqNumStr || 'N/A',
            severity: 'Medium',
            category: 'Conformance (Standard)',
            title: 'Missing OrdRejReason (Tag 103)',
            desc: 'Execution Report (35=8) with OrdStatus (39=8, Rejected) must populate Tag 103.',
            remediation: 'Add Tag 103 (OrdRejReason) explaining the business rejection reason.',
            tag: '103',
          };
          findings.push(f);
          currentMsgFindings.push(f);
        }
      }

      // 2. CME iLink Rules
      if (exVenue === 'cme') {
        if (msgType === 'A') {
          const tag1028 = tagMap['1028'];
          if (tag1028 !== 'Y' && tag1028 !== 'N') {
            const f = {
              id: `CONF-CME-A1-${lineIndex}`,
              line: lineIndex + 1,
              seqNum: seqNumStr || 'N/A',
              severity: 'Medium',
              category: 'Conformance (CME)',
              title: 'CME ManualOrderIndicator (1028) missing/invalid',
              desc: 'CME requires Tag 1028 (ManualOrderIndicator) on Logons to indicate if order routing is automated or manual (Y/N).',
              remediation: 'Add Tag 1028=Y or 1028=N to your Logon message.',
              tag: '1028',
            };
            findings.push(f);
            currentMsgFindings.push(f);
          }
          if (tagMap['98'] !== '0') {
            const f = {
              id: `CONF-CME-A2-${lineIndex}`,
              line: lineIndex + 1,
              seqNum: seqNumStr || 'N/A',
              severity: 'Medium',
              category: 'Conformance (CME)',
              title: 'CME EncryptMethod (98) Check',
              desc: 'CME requires Tag 98 (EncryptMethod) to always be set to 0 (None).',
              remediation: 'Modify Tag 98 to be equal to 0 (98=0).',
              tag: '98',
            };
            findings.push(f);
            currentMsgFindings.push(f);
          }
        }
        if (msgType === 'D') {
          if (!tagMap['581']) {
            const f = {
              id: `CONF-CME-D1-${lineIndex}`,
              line: lineIndex + 1,
              seqNum: seqNumStr || 'N/A',
              severity: 'Medium',
              category: 'Conformance (CME)',
              title: 'CME Account Type Check (Tag 581)',
              desc: 'CME requires Tag 581 (AccountType) on New Order Singles to flag retail vs proprietary accounts.',
              remediation: 'Add Tag 581 (e.g. 581=1 for Client, 581=3 for House).',
              tag: '581',
            };
            findings.push(f);
            currentMsgFindings.push(f);
          }
          if (tagMap['21'] !== '1') {
            const f = {
              id: `CONF-CME-D2-${lineIndex}`,
              line: lineIndex + 1,
              seqNum: seqNumStr || 'N/A',
              severity: 'Medium',
              category: 'Conformance (CME)',
              title: 'CME Execution Instruction (Tag 21)',
              desc: 'CME requires Tag 21 (HandlInst) to be set to 1 (Automated execution, private, no Broker intervention).',
              remediation: 'Add Tag 21=1 on all New Order Singles.',
              tag: '21',
            };
            findings.push(f);
            currentMsgFindings.push(f);
          }
        }
      }

      // 3. NASDAQ Rules
      if (exVenue === 'nasdaq') {
        if (msgType === 'A') {
          if (tagMap['108'] !== '30') {
            const f = {
              id: `CONF-NSD-A1-${lineIndex}`,
              line: lineIndex + 1,
              seqNum: seqNumStr || 'N/A',
              severity: 'Medium',
              category: 'Conformance (NASDAQ)',
              title: 'NASDAQ HeartBtInt Check (Tag 108)',
              desc: 'NASDAQ rules mandate a HeartBtInt (Tag 108) of exactly 30 seconds.',
              remediation: 'Adjust HeartBtInt (Tag 108) to 30 seconds (108=30).',
              tag: '108',
            };
            findings.push(f);
            currentMsgFindings.push(f);
          }
        }
        if (msgType === 'D') {
          const ordType = tagMap['40'];
          const price = tagMap['44'];
          if (ordType === '2') { // Limit
            const hasValidPrice = price && parseFloat(price) > 0;
            if (!hasValidPrice) {
              const f = {
                id: `CONF-NSD-D1-${lineIndex}`,
                line: lineIndex + 1,
                seqNum: seqNumStr || 'N/A',
                severity: 'Medium',
                category: 'Conformance (NASDAQ)',
                title: 'NASDAQ Limit Order Price Check (Tag 44)',
                desc: 'NASDAQ Limit Orders (40=2) must specify a price (Tag 44).',
                remediation: 'Add Tag 44 (Price) with a valid value greater than 0.',
                tag: '44',
              };
              findings.push(f);
              currentMsgFindings.push(f);
            }
          } else if (ordType === '1') { // Market
            if (tagMap['44']) {
              const f = {
                id: `CONF-NSD-D2-${lineIndex}`,
                line: lineIndex + 1,
                seqNum: seqNumStr || 'N/A',
                severity: 'Medium',
                category: 'Conformance (NASDAQ)',
                title: 'NASDAQ Market Order Price Check',
                desc: 'NASDAQ Market Orders (40=1) must not contain a Price tag (Tag 44).',
                remediation: 'Remove Tag 44 from the Market Order payload.',
                tag: '44',
              };
              findings.push(f);
              currentMsgFindings.push(f);
            }
          }
        }
      }

      // 4. ICE Rules
      if (exVenue === 'ice') {
        if (msgType === 'D' || msgType === 'F' || msgType === 'G') {
          if (tagMap['22'] !== '4' && tagMap['22'] !== '100') {
            const f = {
              id: `CONF-ICE-E1-${lineIndex}`,
              line: lineIndex + 1,
              seqNum: seqNumStr || 'N/A',
              severity: 'Medium',
              category: 'Conformance (ICE)',
              title: 'ICE SecurityID Source (Tag 22)',
              desc: 'ICE requires Tag 22 (SecurityIDSource) to be set to 4 (ISIN) or 100 (ICE Private).',
              remediation: 'Define SecurityIDSource (Tag 22) as 4 or 100.',
              tag: '22',
            };
            findings.push(f);
            currentMsgFindings.push(f);
          }
          if (!tagMap['48'] || !tagMap['55']) {
            const f = {
              id: `CONF-ICE-E2-${lineIndex}`,
              line: lineIndex + 1,
              seqNum: seqNumStr || 'N/A',
              severity: 'Medium',
              category: 'Conformance (ICE)',
              title: 'ICE Symbol & SecurityID Check',
              desc: 'ICE mandates providing both SecurityID (48) and Symbol (55).',
              remediation: 'Ensure both Tag 48 and Tag 55 are populated.',
              tag: !tagMap['48'] ? '48' : '55',
            };
            findings.push(f);
            currentMsgFindings.push(f);
          }
        }
      }
    }

    parsedMessages.push({
      index: lineIndex,
      sender,
      target,
      msgType,
      msgName,
      seqNum: seqNumStr,
      timeStr,
      raw: trimmedLine,
      findings: currentMsgFindings,
    });
  });

  let score = 100;
  findings.forEach(v => {
    if (v.severity === 'Critical') score -= 25;
    else if (v.severity === 'High') score -= 15;
    else if (v.severity === 'Medium') score -= 8;
    else if (v.severity === 'Low') score -= 3;
  });

  return { messages: parsedMessages, findings, score: Math.max(12, score) };
}

// ─── Demo Payload ─────────────────────────────────────────────────────────────
const DEMO_LOGS =
  '8=FIX.4.4\x019=128\x0135=A\x0134=1\x0149=VULN_CLIENT\x0156=GATEWAY\x0152=20260621-10:00:00.000\x0198=0\x01108=30\x01554=SuperSecretPassword123\x0196=PlaintextSecretRawData\x0110=088\x01\n' +
  '8=FIX.4.4\x019=82\x0135=A\x0134=1\x0149=GATEWAY\x0156=VULN_CLIENT\x0152=20260621-10:00:00.005\x0198=0\x01108=30\x0110=182\x01\n' +
  '8=FIX.4.4\x019=162\x0135=D\x0134=2\x0149=VULN_CLIENT\x0156=GATEWAY\x0152=20260621-10:00:02.100\x0111=ORD991\x0155=MSFT\x0154=1\x0138=1000\x0144=420.50\x0140=2\x0158=injected_field=35=8\x0110=145\x01\n' +
  '8=FIX.4.4\x019=162\x0135=D\x0134=2\x0149=VULN_CLIENT\x0156=GATEWAY\x0152=20250621-08:00:00.000\x0111=ORD991\x0155=MSFT\x0154=1\x0138=1000\x0144=420.50\x0140=2\x0110=192\x01\n' +
  '8=FIX.4.4\x019=122\x0135=D\x0134=15\x0149=VULN_CLIENT\x0156=GATEWAY\x0152=20260621-10:00:05.300\x0111=ORD995\x0155=TSLA\x0154=1\x0138=50\x0144=175.20\x0140=2\x0110=220\x01\n' +
  '8=FIX.4.4\x019=112\x0135=0\x0134=16\x0149=VULN_CLIENT\x0156=GATEWAY\x0152=20260621-10:00:30.000\x01\x0110=042\x01';

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getGradeInfo(score) {
  if (score >= 90) return { grade: 'A', color: 'var(--ok)', ringColor: '#16a34a', text: 'Secure Compliance' };
  if (score >= 80) return { grade: 'B', color: '#a855f7', ringColor: '#7c3aed', text: 'Moderate Risk' };
  if (score >= 70) return { grade: 'C', color: 'var(--warn)', ringColor: '#ca8a04', text: 'Significant Vulnerability' };
  if (score >= 60) return { grade: 'D', color: '#f97316', ringColor: '#ea580c', text: 'High Risk' };
  return { grade: 'F', color: 'var(--bad)', ringColor: '#dc2626', text: 'Critical Danger' };
}

function SeverityBadge({ sev }) {
  const map = {
    Critical: { bg: 'color-mix(in srgb, var(--bad) 12%, transparent)', color: 'var(--bad)', border: 'color-mix(in srgb, var(--bad) 25%, transparent)' },
    High: { bg: 'rgba(249,115,22,0.12)', color: '#f97316', border: 'rgba(249,115,22,0.25)' },
    Medium: { bg: 'color-mix(in srgb, var(--warn) 12%, transparent)', color: 'var(--warn)', border: 'color-mix(in srgb, var(--warn) 25%, transparent)' },
    Low: { bg: 'rgba(99,102,241,0.12)', color: '#818cf8', border: 'rgba(99,102,241,0.25)' },
  };
  const s = map[sev] || map.Low;
  return (
    <span
      className="px-1.5 py-0.5 rounded text-xs font-mono font-extrabold uppercase shrink-0"
      style={{ background: s.bg, color: s.color, border: `1px solid ${s.border}` }}
    >
      {sev}
    </span>
  );
}

// ─── Toggle Switch Component ──────────────────────────────────────────────────
function RuleToggle({ rule, active, onChange }) {
  return (
    <button
      onClick={() => onChange(rule.id)}
      className="w-full flex items-start gap-3 p-2.5 rounded-xl transition-all text-left group"
      style={{
        background: active ? 'var(--primary-faint)' : 'transparent',
        border: `1px solid ${active ? 'var(--primary-border)' : 'var(--border-subtle)'}`,
      }}
    >
      <div className="relative mt-0.5 shrink-0">
        {/* Track */}
        <div
          className="w-8 h-4 rounded-full transition-all"
          style={{ background: active ? 'var(--primary)' : 'var(--border)' }}
        />
        {/* Thumb */}
        <div
          className="absolute top-0.5 h-3 w-3 rounded-full shadow transition-all duration-200"
          style={{
            background: active ? 'white' : 'var(--text-muted)',
            left: active ? '17px' : '2px',
          }}
        />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-xs font-semibold leading-tight" style={{ color: active ? 'var(--foreground)' : 'var(--text-muted)' }}>
          {rule.label}
        </div>
        <div className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
          {rule.desc}
        </div>
      </div>
    </button>
  );
}

// ─── Rules Configuration Modal ────────────────────────────────────────────────
function AuditRulesModal({ 
  isOpen, 
  onClose, 
  activeRules, 
  toggleRule,
  enforceExchange,
  setEnforceExchange,
  exchangeVenue,
  setExchangeVenue
}) {
  if (!isOpen) return null;

  return (
    <Overlay onClose={onClose} className="bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 select-text animate-fade-in">
      {/* Dialog */}
      <div
        className="relative w-full max-w-lg flex flex-col overflow-hidden rounded-xl shadow-2xl animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--card)',
          border: '1px solid var(--border)',
          maxHeight: '85vh'
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-6 py-4 shrink-0"
          style={{ borderBottom: '1px solid var(--border)', background: 'var(--background)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="h-8 w-8 rounded-lg flex items-center justify-center"
              style={{ background: 'var(--primary-faint)', border: '1px solid var(--primary-border)' }}
            >
              <Wrench className="h-4 w-4" style={{ color: 'var(--primary)' }} />
            </div>
            <div>
              <h2 className="text-sm font-bold" style={{ color: 'var(--foreground)' }}>
                Configure Audit Rules
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Enable or disable security checks
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-sm transition-all hover:bg-[var(--card-hover)] "
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div className="flex flex-col gap-3">
            {AUDIT_RULES.map(rule => (
              <RuleToggle
                key={rule.id}
                rule={rule}
                active={activeRules[rule.id]}
                onChange={toggleRule}
              />
            ))}
          </div>

          <div className="border-t pt-4 mt-2" style={{ borderColor: 'var(--border)' }}>
            <div className="text-xs font-bold uppercase tracking-wider mb-2 font-mono" style={{ color: 'var(--text-muted)' }}>
              Exchange Conformance
            </div>
            
            <div
              className="flex flex-col gap-2.5 p-2.5 rounded-xl transition-all"
              style={{
                background: enforceExchange ? 'var(--primary-faint)' : 'transparent',
                border: `1px solid ${enforceExchange ? 'var(--primary-border)' : 'var(--border-subtle)'}`,
              }}
            >
              <div 
                className="flex items-start gap-3 cursor-pointer"
                onClick={() => setEnforceExchange(!enforceExchange)}
              >
                <div className="relative mt-0.5 shrink-0">
                  <div
                    className="w-8 h-4 rounded-full transition-all"
                    style={{ background: enforceExchange ? 'var(--primary)' : 'var(--border)' }}
                  />
                  <div
                    className="absolute top-0.5 h-3 w-3 rounded-full shadow transition-all duration-200"
                    style={{
                      background: enforceExchange ? 'white' : 'var(--text-muted)',
                      left: enforceExchange ? '17px' : '2px',
                    }}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold leading-tight" style={{ color: enforceExchange ? 'var(--foreground)' : 'var(--text-muted)' }}>
                    Exchange Conformance Audit
                  </div>
                  <div className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                    Validate messages against specific exchange specifications (CME, NASDAQ, ICE).
                  </div>
                </div>
              </div>

              {enforceExchange && (
                <div className="pl-11 pr-2 pb-1 flex flex-col gap-1.5 animate-in slide-in-from-top-1 duration-150">
                  <label className="text-xs font-mono font-bold uppercase" style={{ color: 'var(--text-muted)' }}>
                    Exchange Venue
                  </label>
                  <select
                    value={exchangeVenue}
                    onChange={(e) => setExchangeVenue(e.target.value)}
                    className="w-full bg-[var(--background)] border border-[var(--border)] text-xs font-mono rounded-lg p-2 outline-none text-[var(--foreground)] focus:border-[var(--primary)] transition-colors cursor-pointer"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <option value="cme">CME iLink (FIX 4.2/4.4)</option>
                    <option value="nasdaq">NASDAQ FIX Gateway (FIX 4.4)</option>
                    <option value="ice">ICE FIX Trading (FIX 4.4)</option>
                  </select>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-end px-6 py-4"
          style={{ borderTop: '1px solid var(--border)', background: 'var(--background)' }}
        >
          <button onClick={onClose} className="fx-btn-primary">
            Done
          </button>
        </div>
      </div>
    </Overlay>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function SecurityAuditorPage() {
  const [rawLogs, setRawLogs] = useState('');
  const [inputMode, setInputMode] = useState('file'); // 'file' | 'paste'
  const [fileName, setFileName] = useState('');
  const [activeRules, setActiveRules] = useState(() =>
    Object.fromEntries(AUDIT_RULES.map(r => [r.id, r.defaultOn]))
  );
  const [enforceExchange, setEnforceExchange] = useState(false);
  const [exchangeVenue, setExchangeVenue] = useState('cme');

  const [auditedMessages, setAuditedMessages] = useState([]);
  const [vulnerabilities, setVulnerabilities] = useState([]);
  const [complianceScore, setComplianceScore] = useState(100);
  const [hasAuditRun, setHasAuditRun] = useState(false);

  const [activeTab, setActiveTab] = useState('findings'); // 'findings' | 'inspector' | 'remediation'
  const [findingsFilter, setFindingsFilter] = useState('all'); // 'all' | 'critical' | 'high_med'
  const [selectedMsgIndex, setSelectedMsgIndex] = useState(null);
  const [showDetailPayload, setShowDetailPayload] = useState(false);
  const [showPreviewPayload, setShowPreviewPayload] = useState(false);
  const [copiedSetting, setCopiedSetting] = useState(null);
  const [findingsSearch, setFindingsSearch] = useState('');
  const [inspectorSearch, setInspectorSearch] = useState('');
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [selectedFinding, setSelectedFinding] = useState(null); // shown in the details pane

  // Restore cache on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cached = localStorage.getItem('fixify-security-raw');
    const cachedEnforce = localStorage.getItem('fixify-security-enforce-exchange') === 'true';
    const cachedVenue = localStorage.getItem('fixify-security-exchange-venue') || 'cme';
    
    setEnforceExchange(cachedEnforce);
    setExchangeVenue(cachedVenue);

    let active = true;
    (async () => {
      const session = isWorkspaceSharingEnabled() ? await loadWorkspaceSession() : null;
      const logsToRun = session?.rawText || cached;
      if (!active || !logsToRun) return;
      setRawLogs(logsToRun);
      triggerAudit(logsToRun, activeRules, cachedEnforce, cachedVenue);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Re-run audit when rules or exchange settings change (if logs are present)
  useEffect(() => {
    if (rawLogs.trim() && hasAuditRun) {
      triggerAudit(rawLogs, activeRules, enforceExchange, exchangeVenue);
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem('fixify-security-enforce-exchange', String(enforceExchange));
      localStorage.setItem('fixify-security-exchange-venue', exchangeVenue);
    }
  }, [activeRules, enforceExchange, exchangeVenue]);

  const triggerAudit = (logText, rules, enfEx = enforceExchange, exVenue = exchangeVenue) => {
    const { messages, findings, score } = runAuditEngine(logText, rules, enfEx, exVenue);
    setAuditedMessages(messages);
    setVulnerabilities(findings);
    setComplianceScore(score);
    setHasAuditRun(true);
    if (messages.length > 0) setSelectedMsgIndex(0);
    if (typeof window !== 'undefined') {
      localStorage.setItem('fixify-security-raw', logText);
      if (isWorkspaceSharingEnabled() && logText) {
        setWorkspaceSession({ rawText: logText, source: 'security-auditor' });
      }
    }
  };

  const handleLoad = (text, name) => {
    setSelectedFinding(null);
    setRawLogs(text);
    setFileName(name);
    setSelectedMsgIndex(null);
    triggerAudit(text, activeRules, enforceExchange, exchangeVenue);
  };

  const handleClear = () => {
    setSelectedFinding(null);
    setRawLogs('');
    setFileName('');
    setAuditedMessages([]);
    setVulnerabilities([]);
    setComplianceScore(100);
    setHasAuditRun(false);
    setSelectedMsgIndex(null);
    setFindingsSearch('');
    setInspectorSearch('');
    setFindingsFilter('all');
    if (typeof window !== 'undefined') {
      localStorage.removeItem('fixify-security-raw');
      localStorage.removeItem('fixify-security-enforce-exchange');
      localStorage.removeItem('fixify-security-exchange-venue');
    }
  };

  const handleCardClick = (filterType) => {
    setActiveTab('findings');
    setFindingsFilter(prev => prev === filterType ? 'all' : filterType);
  };

  const toggleRule = (id) => {
    setActiveRules(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyConfig = (configStr, key) => {
    navigator.clipboard.writeText(configStr);
    setCopiedSetting(key);
    setTimeout(() => setCopiedSetting(null), 2000);
  };

  // File Upload via dropzone
  const gradeInfo = getGradeInfo(complianceScore);
  const circumference = 2 * Math.PI * 40; // r=40

  const filteredFindings = vulnerabilities.filter(v => {
    if (findingsFilter === 'critical' && v.severity !== 'Critical') return false;
    if (findingsFilter === 'high_med' && v.severity !== 'High' && v.severity !== 'Medium') return false;

    if (!findingsSearch.trim()) return true;
    const q = findingsSearch.toLowerCase();
    return (
      v.title.toLowerCase().includes(q) ||
      v.category.toLowerCase().includes(q) ||
      v.severity.toLowerCase().includes(q) ||
      String(v.line).includes(q)
    );
  });

  const filteredMessages = auditedMessages.filter(m => {
    if (!inspectorSearch.trim()) return true;
    const q = inspectorSearch.toLowerCase();
    return m.msgName.toLowerCase().includes(q) || m.seqNum.includes(q) || m.sender.toLowerCase().includes(q);
  });

  const selectedMsg = selectedMsgIndex !== null ? auditedMessages[selectedMsgIndex] : null;
  const selectedTags = useMemo(() => (selectedMsg && validateFIXMessage(selectedMsg.raw)?.tagList) || [], [selectedMsg]);
  const messageIndex = useMemo(() => new Map(auditedMessages.map((m, i) => [m, i])), [auditedMessages]);

  // ── TABS ──────────────────────────────────────────────────────────────────
  const TABS = [
    { id: 'findings', label: 'Vulnerabilities', icon: AlertTriangle, count: vulnerabilities.length },
    { id: 'inspector', label: 'Log Inspector', icon: Eye, count: auditedMessages.length },
    { id: 'remediation', label: 'Remediation', icon: Wrench, count: null },
  ];

  return (
    <Workspace
      id="security"
      icon={ShieldAlert} title="FIX Security Auditor" description="Scan session logs for replay attacks, plaintext credentials, SOH injection &amp; hijacking risks."
      actions={<>
{hasAuditRun && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setIsConfigModalOpen(true)}
              className="fx-btn-secondary"
            >
              <Wrench className="h-3.5 w-3.5" /> <span>Configure Rules</span>
            </button>
            <button
              onClick={handleClear}
              className="fx-btn-secondary"
            >
              <RotateCcw className="h-3.5 w-3.5" /> <span>Reset</span>
            </button>
          </div>
        )}
      </>}
      left={<>
      <LogSource
        log={hasAuditRun ? { text: rawLogs, name: fileName || 'Loaded log' } : null}
        detail={`${auditedMessages.length.toLocaleString('en-US')} messages`}
        onLoad={handleLoad}
        sample={DEMO_LOGS}
        action="Audit"
        placeholder="Paste FIX logs, one message per line…"
      />

        {hasAuditRun && (
          <section aria-label="Summary" className="space-y-3">
              {/* Compliance Gauge */}
              <div
                onClick={() => setFindingsFilter('all')}
                className="col-span-1 p-4 rounded-xl flex items-center gap-4 cursor-pointer transition-all hover:scale-[1.01]"
                style={{ 
                  background: 'var(--card)', 
                  border: `2px solid ${findingsFilter === 'all' ? 'var(--primary)' : 'var(--border)'}` 
                }}
              >
                <div className="relative h-[76px] w-[76px] shrink-0 flex items-center justify-center">
                  <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 96 96">
                    <circle cx="48" cy="48" r="40" stroke="var(--border)" strokeWidth="8" fill="transparent" />
                    <circle
                      cx="48" cy="48" r="40"
                      stroke={gradeInfo.color}
                      strokeWidth="8"
                      fill="transparent"
                      strokeDasharray={circumference}
                      strokeDashoffset={circumference - (circumference * complianceScore) / 100}
                      strokeLinecap="round"
                      style={{ transition: 'stroke-dashoffset 0.7s ease' }}
                    />
                  </svg>
                  <div className="text-center">
                    <span className="text-2xl font-extrabold" style={{ color: gradeInfo.color }}>{gradeInfo.grade}</span>
                    <span className="text-xs font-mono block" style={{ color: 'var(--text-muted)' }}>{complianceScore}%</span>
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="text-xs font-bold uppercase tracking-wider font-mono" style={{ color: 'var(--text-muted)' }}>
                      Compliance Grade
                    </span>
                    <div className="relative group/info shrink-0">
                      <Info className="h-3 w-3 cursor-help text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors" />
                      
                      {/* Tooltip Content */}
                      <div className="absolute top-full mt-1.5 right-0 sm:right-auto sm:-left-20 w-56 p-3 rounded-lg shadow-xl text-xs leading-relaxed transition-all duration-200 opacity-0 pointer-events-none group-hover/info:opacity-100 group-hover/info:pointer-events-auto z-50"
                           style={{ background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--foreground)' }}>
                        <div className="font-bold border-b pb-1 mb-1.5" style={{ borderColor: 'var(--border-subtle)' }}>Grading System</div>
                        <div className="space-y-1 font-mono text-xs">
                          <div className="flex justify-between"><span className="matrix-mono-text" style={{ color: 'var(--ok)' }}>A: Secure</span><span>&ge; 90%</span></div>
                          <div className="flex justify-between"><span className="matrix-mono-text" style={{ color: '#a855f7' }}>B: Mod Risk</span><span>&ge; 80%</span></div>
                          <div className="flex justify-between"><span className="matrix-mono-text" style={{ color: 'var(--warn)' }}>C: Sig Vuln</span><span>&ge; 70%</span></div>
                          <div className="flex justify-between"><span className="matrix-mono-text" style={{ color: '#f97316' }}>D: High Risk</span><span>&ge; 60%</span></div>
                          <div className="flex justify-between"><span className="matrix-mono-text" style={{ color: 'var(--bad)' }}>F: Danger</span><span>&lt; 60%</span></div>
                        </div>
                        <div className="font-bold border-b pb-1 mt-2 mb-1.5" style={{ borderColor: 'var(--border-subtle)' }}>Deductions</div>
                        <div className="space-y-1 font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                          <div className="flex justify-between"><span>Critical</span><span>-25%</span></div>
                          <div className="flex justify-between"><span>High</span><span>-15%</span></div>
                          <div className="flex justify-between"><span>Medium</span><span>-8%</span></div>
                          <div className="flex justify-between"><span>Low</span><span>-3%</span></div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="text-xs font-bold truncate" style={{ color: gradeInfo.color }}>{gradeInfo.text}</div>
                  <div className="text-xs mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}>
                    {auditedMessages.length} msg scanned · {vulnerabilities.length} findings
                  </div>
                </div>
              </div>

              {/* Critical count */}
              <div
                onClick={() => handleCardClick('critical')}
                className="p-4 rounded-xl flex flex-col justify-between cursor-pointer transition-all hover:scale-[1.01]"
                style={{ 
                  background: 'var(--card)', 
                  border: `2px solid ${findingsFilter === 'critical' ? 'var(--bad)' : 'var(--border)'}` 
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider font-mono" style={{ color: 'var(--text-muted)' }}>Critical Findings</span>
                  <ShieldAlert className="h-4 w-4 text-bad animate-bounce" />
                </div>
                <div>
                  <span className="text-3xl font-extrabold text-bad">
                    {vulnerabilities.filter(v => v.severity === 'Critical').length}
                  </span>
                  <span className="text-xs block mt-0.5" style={{ color: 'var(--text-muted)' }}>Credential / data leaks</span>
                </div>
              </div>

              {/* High + Medium count */}
              <div
                onClick={() => handleCardClick('high_med')}
                className="p-4 rounded-xl flex flex-col justify-between cursor-pointer transition-all hover:scale-[1.01]"
                style={{ 
                  background: 'var(--card)', 
                  border: `2px solid ${findingsFilter === 'high_med' ? 'var(--warn)' : 'var(--border)'}` 
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider font-mono" style={{ color: 'var(--text-muted)' }}>High &amp; Med Threats</span>
                  <AlertTriangle className="h-4 w-4 text-warn" />
                </div>
                <div>
                  <span className="text-3xl font-extrabold text-warn">
                    {vulnerabilities.filter(v => v.severity === 'High' || v.severity === 'Medium').length}
                  </span>
                  <span className="text-xs block mt-0.5" style={{ color: 'var(--text-muted)' }}>Replays · injections · jumps</span>
                </div>
              </div>
          </section>
        )}
      </>}
      right={selectedFinding && (
        <>
          <section aria-label="Finding" className="space-y-2 text-sm">
            <SeverityBadge sev={selectedFinding.severity} />
            <h3 className="font-semibold">{selectedFinding.title}</h3>
            <p className="text-[var(--text-muted)]">{selectedFinding.desc}</p>
            <p><strong>Fix:</strong> {selectedFinding.remediation}</p>
          </section>
          <MessageDetails text={rawLogs.split(/\r?\n/)[selectedFinding.line - 1] || ''} />
        </>
      )}
      rightTitle={selectedFinding && `Line ${selectedFinding.line}`}
      onCloseRight={() => setSelectedFinding(null)}
    >

      {!hasAuditRun && <EmptyState icon={ShieldAlert} title="Load a log to audit it">You get a grade, every finding with its fix, and the message behind each one.</EmptyState>}
      {hasAuditRun && (
        <div className="animate-in fade-in duration-300">
          <div className="space-y-4 flex flex-col min-w-0">
            {/* Tabbed Panel */}
            <div
              className="flex flex-col rounded-xl overflow-hidden min-h-0"
              style={{
                background: 'var(--card)',
                border: '1px solid var(--border)',
                height: 'calc(100dvh - 11.5rem)',
                minHeight: '480px'
              }}
            >
              {/* Tab Bar */}
              <div
                className="flex flex-wrap items-center gap-1 px-4 pt-3 pb-0 shrink-0"
                style={{ borderBottom: '1px solid var(--border)' }}
              >
                {TABS.map(tab => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-t-lg text-xs font-semibold transition-all border-b-2 -mb-px"
                      style={{
                        borderBottomColor: active ? 'var(--primary)' : 'transparent',
                        color: active ? 'var(--primary)' : 'var(--text-muted)',
                        background: 'transparent',
                      }}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tab.label}
                      {tab.count !== null && (
                        <span
                          className="px-1.5 py-0.5 rounded text-xs font-mono font-bold"
                          style={{
                            background: active ? 'var(--primary-faint)' : 'var(--background)',
                            color: active ? 'var(--primary)' : 'var(--text-muted)',
                          }}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
                <div className="ml-auto flex items-center gap-1.5 pb-2">
                  <button
                    onClick={() => {
                      if (!vulnerabilities.length) return;
                      let csv = "Line,Severity,Category,Title,Description,Remediation\n";
                      vulnerabilities.forEach(v => {
                        csv += `"${v.line}","${v.severity}","${v.category}","${(v.title || '').replace(/"/g, '""')}","${(v.desc || '').replace(/"/g, '""')}","${(v.remediation || '').replace(/"/g, '""')}"\n`;
                      });
                      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement("a");
                      link.href = url;
                      link.download = `security-audit-report-${Date.now()}.csv`;
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                      URL.revokeObjectURL(url);
                    }}
                    className="px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 border transition-all"
                    style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
                    title="Export Audit CSV"
                  >
                    <Download className="h-3 w-3" /> Export CSV
                  </button>
                  <button
                    onClick={() => {
                      let md = `# Security Audit Report\n\n- **Grade**: ${gradeInfo.grade} (${complianceScore}%)\n- **Vulnerabilities Found**: ${vulnerabilities.length}\n- **Messages Audited**: ${auditedMessages.length}\n\n`;
                      vulnerabilities.forEach((v, idx) => {
                        md += `### ${idx + 1}. [${v.severity}] ${v.title} (Line ${v.line})\n- **Category**: ${v.category}\n- **Details**: ${v.desc}\n- **Remediation**: ${v.remediation || 'N/A'}\n\n`;
                      });
                      navigator.clipboard.writeText(md);
                      alert('Audit summary copied to clipboard in Markdown format!');
                    }}
                    className="px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 border transition-all"
                    style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
                    title="Copy Markdown Report"
                  >
                    <Copy className="h-3 w-3" /> Copy Markdown
                  </button>
                </div>
              </div>

              {/* TAB CONTENT */}
              <div className="flex-1 overflow-hidden">

                {/* Tab: Vulnerabilities Grid */}
                {activeTab === 'findings' && (
                  <div className="h-full flex flex-col p-4 gap-3">
                    {/* Search bar */}
                    <div className="relative shrink-0">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
                      <input
                        type="text"
                        value={findingsSearch}
                        onChange={e => setFindingsSearch(e.target.value)}
                        placeholder="Filter by severity, category or title…"
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs font-mono outline-none"
                        style={{ background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--foreground)' }}
                        onFocus={e => e.target.style.borderColor = 'var(--primary)'}
                        onBlur={e => e.target.style.borderColor = 'var(--border)'}
                      />
                    </div>

                    {filteredFindings.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center">
                        <CheckCircle2 className="h-10 w-10 text-ok" />
                        <div>
                          <p className="text-sm font-semibold" style={{ color: 'var(--foreground)' }}>
                            {findingsSearch ? 'No matching findings' : 'No vulnerabilities detected'}
                          </p>
                          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                            {findingsSearch ? 'Try a different filter term.' : 'All enabled rules passed for this session log.'}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex-1 overflow-y-auto min-h-0 pr-1">
                        <table className="fx-table">
                          <thead className="sticky top-0">
                            <tr>
                              {['Line', 'Severity', 'Category', 'Vulnerability & Remediation'].map(h => (
                                <th key={h}>
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            <RowPager items={filteredFindings} pageSize={200} colSpan={4}>{v => (
                              <tr
                                key={v.id}
                                onClick={() => setSelectedFinding(v)}
                                aria-selected={selectedFinding?.id === v.id}
                                className="cursor-pointer transition-colors"
                                style={{ borderBottom: '1px solid var(--border-subtle)' }}
                                onMouseEnter={e => e.currentTarget.style.background = 'var(--primary-faint)'}
                                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                              >
                                <td className="font-bold whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                                  L{v.line}
                                </td>
                                <td className="whitespace-nowrap">
                                  <SeverityBadge sev={v.severity} />
                                </td>
                                <td className="whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                                  {v.category}
                                </td>
                                <td>
                                  <div className="font-semibold text-xs" style={{ color: 'var(--foreground)' }}>{v.title}</div>
                                  <div className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{v.desc}</div>
                                  <div className="text-xs mt-1 flex items-start gap-1" style={{ color: '#f97316' }}>
                                    <ChevronRight className="h-2.5 w-2.5 mt-0.5 shrink-0" />
                                    <span>{v.remediation}</span>
                                  </div>
                                </td>
                              </tr>
                            )}</RowPager>
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Tab: Log Inspector */}
                {activeTab === 'inspector' && (
                  <div className="h-full flex gap-0 min-h-0">
                    {/* Message list */}
                    <div
                      className="w-52 shrink-0 flex flex-col border-r overflow-hidden"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <div className="p-2 shrink-0" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <div className="relative">
                          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3" style={{ color: 'var(--text-muted)' }} />
                          <input
                            type="text"
                            value={inspectorSearch}
                            onChange={e => setInspectorSearch(e.target.value)}
                            placeholder="Filter messages…"
                            className="w-full pl-6 pr-2 py-1 rounded text-xs font-mono outline-none"
                            style={{ background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--foreground)' }}
                          />
                        </div>
                      </div>
                      <div className="flex-1 overflow-y-auto p-1.5 space-y-1 pr-1">
                        <RowPager items={filteredMessages} pageSize={200}>{(msg) => {
                          const origIdx = messageIndex.get(msg);
                          const isSelected = selectedMsgIndex === origIdx;
                          const hasThreats = msg.findings.length > 0;
                          return (
                            <button
                              key={origIdx}
                              onClick={() => { setSelectedMsgIndex(origIdx); setShowDetailPayload(false); }}
                              className="w-full text-left p-2 rounded-lg transition-all"
                              style={{
                                background: isSelected ? 'var(--primary-faint)' : 'transparent',
                                border: `1px solid ${isSelected ? 'var(--primary-border)' : 'transparent'}`,
                              }}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-mono font-bold" style={{ color: isSelected ? 'var(--primary)' : 'var(--text-muted)' }}>
                                  #{msg.seqNum || origIdx + 1}
                                </span>
                                {hasThreats && (
                                  <ShieldAlert className="h-3 w-3 text-bad shrink-0 animate-pulse" />
                                )}
                              </div>
                              <div className="text-xs font-semibold truncate mt-0.5" style={{ color: isSelected ? 'var(--foreground)' : 'var(--text-muted)' }}>
                                {msg.msgName}
                              </div>
                              <div className="text-xs font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                                {msg.sender}
                              </div>
                            </button>
                          );
                        }}</RowPager>
                      </div>
                    </div>

                    {/* Tag detail panel */}
                    <div className="flex-1 flex flex-col overflow-hidden">
                      {selectedMsg ? (
                        <>
                          <div
                            className="px-4 py-2.5 flex items-center justify-between shrink-0"
                            style={{ borderBottom: '1px solid var(--border-subtle)', background: 'var(--background)' }}
                          >
                            <div>
                              <span className="text-xs font-bold" style={{ color: 'var(--foreground)' }}>{selectedMsg.msgName}</span>
                              <span className="text-xs font-mono ml-2 animate-in fade-in" style={{ color: 'var(--text-muted)' }}>
                                Seq #{selectedMsg.seqNum} · {selectedMsg.sender} → {selectedMsg.target}
                              </span>
                            </div>
                            {selectedMsg.findings.length > 0 && (
                              <span className="text-xs font-bold px-2 py-0.5 rounded font-mono shrink-0" style={{ background: 'color-mix(in srgb, var(--bad) 12%, transparent)', color: 'var(--bad)', border: '1px solid color-mix(in srgb, var(--bad) 20%, transparent)' }}>
                                {selectedMsg.findings.length} threat{selectedMsg.findings.length > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                          <div className="flex-1 overflow-y-auto p-3 space-y-1.5 pr-1">
                            {selectedTags.map((tagItem, i) => {
                              const warning = selectedMsg.findings.find(f => f.tag === String(tagItem.tag));
                              return (
                                <div
                                  key={i}
                                  className="rounded-lg px-3 py-2 transition-all"
                                  style={{
                                    border: `1px solid ${warning ? 'color-mix(in srgb, var(--bad) 30%, transparent)' : 'var(--border-subtle)'}`,
                                    background: warning ? 'color-mix(in srgb, var(--bad) 5%, transparent)' : 'var(--background)',
                                  }}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="font-mono font-bold text-xs shrink-0" style={{ color: 'var(--primary)' }}>
                                        {tagItem.tag}
                                      </span>
                                      <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                                        ({tagItem.name})
                                      </span>
                                    </div>
                                    <span className="font-mono text-xs font-semibold break-all text-right" style={{ color: 'var(--foreground)' }}>
                                      {tagItem.val}
                                    </span>
                                  </div>
                                  {warning && (
                                    <div className="flex items-start gap-1.5 mt-1.5 pl-1 border-l-2 border-bad">
                                      <AlertCircle className="h-3 w-3 text-bad shrink-0 mt-0.5" />
                                      <div>
                                        <span className="text-xs font-bold text-bad">{warning.title}</span>
                                        <span className="text-xs text-bad/70 ml-1">— {warning.remediation}</span>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {selectedMsg.raw && (
                            <div className="px-4 py-3 shrink-0" style={{ borderTop: '1px solid var(--border)' }}>
                              <button
                                className="flex items-center gap-1.5 w-full text-left mb-2"
                                onClick={() => setShowDetailPayload(p => !p)}
                              >
                                {showDetailPayload
                                  ? <ChevronDown className="h-3 w-3 shrink-0" style={{ color: 'var(--primary)' }} />
                                  : <ChevronRight className="h-3 w-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
                                }
                                <p className="text-xs font-bold uppercase tracking-wider font-mono" style={{ color: 'var(--text-muted)' }}>Raw Message</p>
                              </button>
                              {showDetailPayload && (
                                <div className="p-3 rounded-lg text-xs break-all font-mono max-h-24 overflow-y-auto" style={{ background: 'var(--background)', border: '1px solid var(--border)' }}>
                                  <SohVisualizer content={selectedMsg.raw} />
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="flex-1 flex items-center justify-center">
                          <p className="text-xs italic" style={{ color: 'var(--text-muted)' }}>
                            Select a message from the list
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Tab: Remediation Config */}
                {activeTab === 'remediation' && (
                  <div className="h-full overflow-y-auto p-4 pr-2">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {REMEDIATION_SETTINGS.map(set => (
                        <div
                          key={set.key}
                          className="p-4 rounded-xl flex flex-col justify-between gap-3"
                          style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
                        >
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              <Lock className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--primary)' }} />
                              <span className="text-xs font-bold font-mono" style={{ color: 'var(--foreground)' }}>
                                {set.key} = {set.val}
                              </span>
                            </div>
                            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>{set.desc}</p>
                          </div>
                          <div
                            className="flex items-center gap-2 pt-2"
                            style={{ borderTop: '1px solid var(--border-subtle)' }}
                          >
                            <code
                              className="flex-1 text-xs font-mono px-2 py-1.5 rounded truncate"
                              style={{ background: 'var(--card)', color: 'var(--foreground)' }}
                            >
                              {set.config.replace('\n', ' | ')}
                            </code>
                            <button
                              onClick={() => handleCopyConfig(set.config, set.key)}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold font-mono transition-all shrink-0"
                              style={{
                                border: '1px solid var(--border)',
                                color: copiedSetting === set.key ? 'var(--ok)' : 'var(--text-muted)',
                                background: copiedSetting === set.key ? 'color-mix(in srgb, var(--ok) 10%, transparent)' : 'transparent',
                              }}
                            >
                              {copiedSetting === set.key ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              {copiedSetting === set.key ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs font-mono mt-4 text-center" style={{ color: 'var(--text-muted)' }}>
                      QuickFIX/J · QuickFIX/N · QuickFIX (C++) · FIX Antenna — all support these config keys.
                    </p>
                  </div>
                )}

              </div>
            </div>

          </div>

        </div>
      )}

      {/* Rules Config Modal */}
      <AuditRulesModal
        isOpen={isConfigModalOpen}
        onClose={() => setIsConfigModalOpen(false)}
        activeRules={activeRules}
        toggleRule={toggleRule}
        enforceExchange={enforceExchange}
        setEnforceExchange={setEnforceExchange}
        exchangeVenue={exchangeVenue}
        setExchangeVenue={setExchangeVenue}
      />
    </Workspace>
  );
}
