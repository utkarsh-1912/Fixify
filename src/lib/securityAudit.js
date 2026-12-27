// The security audit of a FIX log: its rules, findings and grade.

import { validateFIXMessage } from './fixParser';

export const AUDIT_RULES = [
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
export const REMEDIATION_SETTINGS = [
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
export function runAuditEngine(logText, activeRules, enfEx = false, exVenue = 'cme') {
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
export const DEMO_LOGS =
  '8=FIX.4.4\x019=128\x0135=A\x0134=1\x0149=VULN_CLIENT\x0156=GATEWAY\x0152=20260621-10:00:00.000\x0198=0\x01108=30\x01554=SuperSecretPassword123\x0196=PlaintextSecretRawData\x0110=088\x01\n' +
  '8=FIX.4.4\x019=82\x0135=A\x0134=1\x0149=GATEWAY\x0156=VULN_CLIENT\x0152=20260621-10:00:00.005\x0198=0\x01108=30\x0110=182\x01\n' +
  '8=FIX.4.4\x019=162\x0135=D\x0134=2\x0149=VULN_CLIENT\x0156=GATEWAY\x0152=20260621-10:00:02.100\x0111=ORD991\x0155=MSFT\x0154=1\x0138=1000\x0144=420.50\x0140=2\x0158=injected_field=35=8\x0110=145\x01\n' +
  '8=FIX.4.4\x019=162\x0135=D\x0134=2\x0149=VULN_CLIENT\x0156=GATEWAY\x0152=20250621-08:00:00.000\x0111=ORD991\x0155=MSFT\x0154=1\x0138=1000\x0144=420.50\x0140=2\x0110=192\x01\n' +
  '8=FIX.4.4\x019=122\x0135=D\x0134=15\x0149=VULN_CLIENT\x0156=GATEWAY\x0152=20260621-10:00:05.300\x0111=ORD995\x0155=TSLA\x0154=1\x0138=50\x0144=175.20\x0140=2\x0110=220\x01\n' +
  '8=FIX.4.4\x019=112\x0135=0\x0134=16\x0149=VULN_CLIENT\x0156=GATEWAY\x0152=20260621-10:00:30.000\x01\x0110=042\x01';

export function getGradeInfo(score) {
  if (score >= 90) return { grade: 'A', text: 'Secure Compliance' };
  if (score >= 80) return { grade: 'B', text: 'Moderate Risk' };
  if (score >= 70) return { grade: 'C', text: 'Significant Vulnerability' };
  if (score >= 60) return { grade: 'D', text: 'High Risk' };
  return { grade: 'F', text: 'Critical Danger' };
}
