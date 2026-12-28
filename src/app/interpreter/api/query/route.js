import { jsonError, rateLimit, readJson } from "@/lib/serverGuards";
import { validateDialect } from "@/lib/workstate";
import { NextResponse } from "next/server";
import { FIX_TAGS, FIX_VALUES } from "@/lib/fixTags";
import { validateFIXMessage } from "@/lib/fixParser";
import yahooFinance from 'yahoo-finance2';
import fix40 from "@/data/FIX/FIX40.json";
import fix41 from "@/data/FIX/FIX41.json";
import fix42 from "@/data/FIX/FIX42.json";
import fix43 from "@/data/FIX/FIX43.json";
import fix44 from "@/data/FIX/FIX44.json";
import fix50 from "@/data/FIX/FIX50.json";
import fixt11 from "@/data/FIX/FIXT11.json";
import fixDescription from "@/data/fix-description.json";
import { logError } from '@/lib/serverLog';
import { answerQuestion } from "@/lib/aura/engine";

const FIX_SPECS = {
  "FIX.4.0": fix40,
  "FIX.4.1": fix41,
  "FIX.4.2": fix42,
  "FIX.4.3": fix43,
  "FIX.4.4": fix44,
  "FIX.5.0": fix50,
  "FIXT.1.1": fixt11
};

const GREETING_WORDS = new Set(["hi", "hello", "hey", "hola", "yo", "greetings", "good morning", "good afternoon", "good evening", "welcome"]);

function isGreeting(query) {
  const normalized = query.trim().toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, "");
  if (GREETING_WORDS.has(normalized)) return true;
  
  const parts = normalized.split(/\s+/);
  if (parts.length === 2 && GREETING_WORDS.has(parts[0]) && parts[1] === "aura") {
    return true;
  }
  return false;
}

function getTagDescription(tagNum) {
  if (fixDescription && Array.isArray(fixDescription.FIX_Tags_Description)) {
    const found = fixDescription.FIX_Tags_Description.find(d => String(d.tag) === String(tagNum));
    if (found) {
      return {
        description: found.description,
        note: found.note
      };
    }
  }
  return null;
}

function formatTimeFIX(date) {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const min = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  const ms = String(date.getUTCMilliseconds()).padStart(2, '0').padEnd(3, '0');
  return `${yyyy}${mm}${dd}-${hh}:${min}:${ss}.${ms}`;
}

function generateResponsePayload(parsed) {
  if (!parsed || !parsed.tags) return null;
  
  const tags = parsed.tags;
  const beginString = tags['8'] || 'FIX.4.2';
  const msgType = tags['35'];
  const sender = tags['49'] || 'SENDER';
  const target = tags['56'] || 'TARGET';
  
  // Flip sender and target for response
  const respSender = target;
  const respTarget = sender;
  
  const sep = parsed.separator || '|';
  const responseFields = [];
  
  // Determine Response MsgType
  let respMsgType = null;
  let explanation = '';
  
  if (msgType === 'A') { // Logon
    respMsgType = 'A';
    explanation = 'In the FIX session protocol, an incoming Logon (35=A) requires an immediate Logon (35=A) response back to confirm session establishment.';
    responseFields.push({ tag: '98', val: '0' }); // EncryptMethod=None
    responseFields.push({ tag: '108', val: tags['108'] || '30' }); // HeartBtInt
  } 
  else if (msgType === '1') { // Test Request
    respMsgType = '0';
    explanation = 'An incoming Test Request (35=1) requires a Heartbeat (35=0) response containing the matching TestReqID (Tag 112) to confirm link status.';
    responseFields.push({ tag: '112', val: tags['112'] || 'TEST_REQ' });
  } 
  else if (msgType === '2') { // Resend Request
    respMsgType = '4';
    explanation = 'An incoming Resend Request (35=2) can be answered with a Sequence Reset (35=4) (with GapFillFlag=Y) to skip administrative messages or sequence gaps.';
    responseFields.push({ tag: '123', val: 'Y' }); // GapFill
    const beginSeq = parseInt(tags['7'] || '1', 10);
    const endSeq = parseInt(tags['16'] || '1', 10);
    responseFields.push({ tag: '36', val: String(endSeq > 0 ? endSeq + 1 : beginSeq + 5) }); // NewSeqNo
  } 
  else if (msgType === 'D') { // New Order Single
    respMsgType = '8';
    explanation = 'A New Order Single (35=D) is processed by the execution engine, which responds with an Execution Report (35=8) confirming the order status as New (OrdStatus 39=0).';
    responseFields.push({ tag: '37', val: 'ORD_' + Math.floor(100000 + Math.random() * 900000) }); // OrderID
    responseFields.push({ tag: '11', val: tags['11'] || 'CLORD_NEW' }); // ClOrdID
    responseFields.push({ tag: '17', val: 'EXEC_' + Math.floor(100000 + Math.random() * 900000) }); // ExecID
    responseFields.push({ tag: '150', val: '0' }); // ExecType = New
    responseFields.push({ tag: '39', val: '0' }); // OrdStatus = New
    if (tags['55']) responseFields.push({ tag: '55', val: tags['55'] }); // Symbol
    if (tags['54']) responseFields.push({ tag: '54', val: tags['54'] }); // Side
    if (tags['38']) responseFields.push({ tag: '38', val: tags['38'] }); // OrderQty
    if (tags['44']) responseFields.push({ tag: '44', val: tags['44'] }); // Price
    if (tags['15']) responseFields.push({ tag: '15', val: tags['15'] }); // Currency
    responseFields.push({ tag: '151', val: tags['38'] || '100' }); // LeavesQty
    responseFields.push({ tag: '14', val: '0' }); // CumQty
    responseFields.push({ tag: '6', val: tags['44'] || '0.00' }); // AvgPx
    responseFields.push({ tag: '60', val: formatTimeFIX(new Date()) }); // TransactTime
  } 
  else if (msgType === 'F') { // Order Cancel Request
    respMsgType = '8';
    explanation = 'An Order Cancel Request (35=F) is acknowledged with an Execution Report (35=8) indicating the order has been successfully Canceled (OrdStatus 39=4).';
    responseFields.push({ tag: '37', val: 'ORD_' + Math.floor(100000 + Math.random() * 900000) }); // OrderID
    responseFields.push({ tag: '11', val: tags['11'] || 'CLORD_CANCEL' }); // ClOrdID
    responseFields.push({ tag: '41', val: tags['41'] || 'CLORD_ORIG' }); // OrigClOrdID
    responseFields.push({ tag: '17', val: 'EXEC_' + Math.floor(100000 + Math.random() * 900000) }); // ExecID
    responseFields.push({ tag: '150', val: '4' }); // ExecType = Canceled
    responseFields.push({ tag: '39', val: '4' }); // OrdStatus = Canceled
    if (tags['55']) responseFields.push({ tag: '55', val: tags['55'] }); // Symbol
    if (tags['54']) responseFields.push({ tag: '54', val: tags['54'] }); // Side
    if (tags['38']) responseFields.push({ tag: '38', val: tags['38'] }); // OrderQty
    responseFields.push({ tag: '151', val: '0' }); // LeavesQty
    responseFields.push({ tag: '14', val: tags['38'] || '100' }); // CumQty
    responseFields.push({ tag: '6', val: '0.00' }); // AvgPx
    responseFields.push({ tag: '60', val: formatTimeFIX(new Date()) }); // TransactTime
  } 
  else if (msgType === 'G') { // Order Cancel/Replace Request
    respMsgType = '8';
    explanation = 'An Order Cancel/Replace Request (35=G) is acknowledged with an Execution Report (35=8) confirming the order has been Replaced (OrdStatus 39=5).';
    responseFields.push({ tag: '37', val: 'ORD_' + Math.floor(100000 + Math.random() * 900000) }); // OrderID
    responseFields.push({ tag: '11', val: tags['11'] || 'CLORD_REPLACE' }); // ClOrdID
    responseFields.push({ tag: '41', val: tags['41'] || 'CLORD_ORIG' }); // OrigClOrdID
    responseFields.push({ tag: '17', val: 'EXEC_' + Math.floor(100000 + Math.random() * 900000) }); // ExecID
    responseFields.push({ tag: '150', val: '5' }); // ExecType = Replaced
    responseFields.push({ tag: '39', val: '5' }); // OrdStatus = Replaced
    if (tags['55']) responseFields.push({ tag: '55', val: tags['55'] }); // Symbol
    if (tags['54']) responseFields.push({ tag: '54', val: tags['54'] }); // Side
    if (tags['38']) responseFields.push({ tag: '38', val: tags['38'] }); // OrderQty
    if (tags['44']) responseFields.push({ tag: '44', val: tags['44'] }); // Price
    responseFields.push({ tag: '151', val: tags['38'] || '100' }); // LeavesQty
    responseFields.push({ tag: '14', val: '0' }); // CumQty
    responseFields.push({ tag: '6', val: tags['44'] || '0.00' }); // AvgPx
    responseFields.push({ tag: '60', val: formatTimeFIX(new Date()) }); // TransactTime
  }
  
  if (!respMsgType) return null;
  
  // Swap OnBehalfOfCompID (115) and DeliverToCompID (128)
  if (tags['115']) {
    responseFields.push({ tag: '128', val: tags['115'] });
  }
  if (tags['128']) {
    responseFields.push({ tag: '115', val: tags['128'] });
  }
  
  // Assemble headers
  const headerFields = [
    { tag: '35', val: respMsgType },
    { tag: '49', val: respSender },
    { tag: '56', val: respTarget }
  ];
  
  const seqNum = parseInt(tags['34'] || '0', 10);
  headerFields.push({ tag: '34', val: String(seqNum > 0 ? seqNum + 1 : 1) });
  headerFields.push({ tag: '52', val: formatTimeFIX(new Date()) });
  
  const allBodyFields = [...headerFields, ...responseFields];
  
  // Calculate body length
  const bodyText = allBodyFields.map(f => `${f.tag}=${f.val}`).join(sep) + sep;
  const bodyLength = bodyText.length;
  
  const fullMessageUpToTen = `8=${beginString}${sep}9=${bodyLength}${sep}${bodyText}`;
  
  // Calculate Checksum
  const standardDelimited = fullMessageUpToTen.split(sep).join('\x01');
  let sum = 0;
  for (let i = 0; i < standardDelimited.length; i++) {
    sum += standardDelimited.charCodeAt(i);
  }
  const checksumVal = (sum % 256).toString().padStart(3, '0');
  
  const rawResponse = `${fullMessageUpToTen}10=${checksumVal}${sep}`;
  
  return {
    rawResponse,
    explanation,
    respMsgTypeName: FIX_VALUES['35']?.[respMsgType] || respMsgType
  };
}

function analyzeSessionRouting(parsed) {
  if (!parsed || !parsed.tags) return null;
  const tags = parsed.tags;
  const sender = tags['49'];
  const target = tags['56'];
  
  if (!sender && !target) return null;
  
  let analysis = `### Session Routing Analysis\n`;
  if (sender) analysis += `- **SenderCompID (49)**: \`${sender}\`\n`;
  if (target) analysis += `- **TargetCompID (56)**: \`${target}\`\n`;
  
  if (sender && target) {
    if (sender === target) {
      analysis += `- **[Warning] Routing Validation Error**: \`SenderCompID\` and \`TargetCompID\` are identical (\`${sender}\`). A sender cannot send a message to itself in a standard FIX session routing configuration.\n`;
    } else {
      analysis += `- **Direction**: Message is routing from **${sender}** to **${target}**.\n`;
    }
  } else {
    analysis += `- **[Warning] Missing Routing Field**: Both session routing fields (49 & 56) are recommended to establish standard sequence and session tracking context.\n`;
  }
  
  // Third-party routing tags 115 and 128
  const onBehalfOf = tags['115'];
  const deliverTo = tags['128'];
  if (onBehalfOf) {
    analysis += `- **OnBehalfOfCompID (115)**: \`${onBehalfOf}\` *(Indicates this message is being sent on behalf of third-party firm ${onBehalfOf})*\n`;
  }
  if (deliverTo) {
    analysis += `- **DeliverToCompID (128)**: \`${deliverTo}\` *(Indicates this message is intended to be delivered to third-party firm ${deliverTo} via an intermediary)*\n`;
  }
  
  // SubIDs or LocationIDs
  const senderSub = tags['50'];
  const targetSub = tags['57'];
  if (senderSub) analysis += `- **SenderSubID (50)**: \`${senderSub}\` *(Sub-routing identifier for the sending entity)*\n`;
  if (targetSub) analysis += `- **TargetSubID (57)**: \`${targetSub}\` *(Sub-routing identifier for the target entity)*\n`;
  
  const senderLoc = tags['142'];
  const targetLoc = tags['143'];
  if (senderLoc) analysis += `- **SenderLocationID (142)**: \`${senderLoc}\`\n`;
  if (targetLoc) analysis += `- **TargetLocationID (143)**: \`${targetLoc}\`\n`;
  
  return analysis;
}

function detectVersion(queryText) {
  const q = queryText.toUpperCase();
  if (q.includes("FIX 4.0") || q.includes("FIX.4.0") || q.includes("FIX40")) return "FIX.4.0";
  if (q.includes("FIX 4.1") || q.includes("FIX.4.1") || q.includes("FIX41")) return "FIX.4.1";
  if (q.includes("FIX 4.2") || q.includes("FIX.4.2") || q.includes("FIX42")) return "FIX.4.2";
  if (q.includes("FIX 4.3") || q.includes("FIX.4.3") || q.includes("FIX43")) return "FIX.4.3";
  if (q.includes("FIX 4.4") || q.includes("FIX.4.4") || q.includes("FIX44")) return "FIX.4.4";
  if (q.includes("FIX 5.0") || q.includes("FIX.5.0") || q.includes("FIX50")) return "FIX.5.0";
  if (q.includes("FIXT 1.1") || q.includes("FIXT.1.1") || q.includes("FIXT1.1") || q.includes("FIXT11")) return "FIXT.1.1";
  
  // Regex match for arbitrary versions like FIX 4.3 or FIX 5.2 or FIX4.3
  const match = q.match(/FIX(?:T)?\.?\s*(\d)\.?\s*(\d)/i);
  if (match) {
    return `FIX.${match[1]}.${match[2]}`;
  }
  return null;
}

// Check if message is a FIX message (supports single or multi-line)
function looksLikeFIX(input) {
  if (!input) return false;
  return input.split("\n").some(line => /^8=FIX\./.test(line.trim()));
}

function auditMultiMessageStream(lines) {
  const parsedMessages = [];
  const errors = [];
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const parsed = validateFIXMessage(line);
    if (parsed) {
      parsedMessages.push(parsed);
    } else {
      errors.push(`Line ${i + 1}: Failed to parse FIX message structure.`);
    }
  }

  if (parsedMessages.length === 0) {
    return {
      answer: `### Multi-Message Audit Results\n\nFailed to parse any valid FIX messages in the stream.`,
      table: null
    };
  }

  // 1. Determine Sender/Target roles for sequence diagram
  const leftNode = parsedMessages[0].tags['49'] || 'CLIENT';
  const rightNode = parsedMessages[0].tags['56'] || 'BROKER';

  // 2. Perform sequence validation
  const seqWarnings = [];
  const seqs = parsedMessages.map(m => ({
    num: parseInt(m.tags['34'], 10),
    msgType: m.tags['35'],
    msgTypeName: m.msgTypeName
  })).filter(s => !isNaN(s.num));

  // Check logon first message
  if (parsedMessages[0].tags['35'] !== 'A') {
    seqWarnings.push(`- ⚠️ **First message is not Logon (35=A)**: Session establishment should precede application messages. Found message type \`${parsedMessages[0].tags['35']}\` (${parsedMessages[0].msgTypeName}) instead.`);
  }

  // Check sequence numbers
  for (let i = 0; i < seqs.length; i++) {
    const curr = seqs[i];
    
    // Check duplicates
    const duplicates = seqs.filter(s => s.num === curr.num);
    const firstIndex = seqs.findIndex(s => s.num === curr.num);
    if (duplicates.length > 1 && i === firstIndex) {
      seqWarnings.push(`- ⚠️ **Duplicate MsgSeqNum (${curr.num}) detected**: Ensure Tag \`43\` (PossDupFlag) is set to 'Y' if this is a retransmitted duplicate, otherwise this constitutes a session violation.`);
    }
    
    // Check gap with previous sequence
    if (i > 0) {
      const prev = seqs[i - 1];
      if (curr.num > prev.num + 1) {
        const gapStart = prev.num + 1;
        const gapEnd = curr.num - 1;
        const range = gapStart === gapEnd ? `${gapStart}` : `${gapStart}-${gapEnd}`;
        seqWarnings.push(`- ⚠️ **Sequence Gap Detected**: Gap between MsgSeqNum \`${prev.num}\` and \`${curr.num}\`. Expected the counterparty to issue a **Resend Request (35=2)** for sequence range \`${range}\`.`);
      }
    }
  }

  // Check integrity checks
  const integrityWarnings = [];
  parsedMessages.forEach((m, idx) => {
    if (!m.isValid) {
      integrityWarnings.push(`- Line ${idx + 1} (${m.msgTypeName}): ${m.errors.join('; ')}`);
    }
  });

  // 3. Construct Visual Flowchart
  let diagram = `### Visual Session Sequence Flow\n\n`;
  diagram += `\`\`\`text\n`;
  
  const leftPad = leftNode.padEnd(12, ' ');
  const rightPad = rightNode.padStart(12, ' ');
  diagram += `   ${leftPad}                ${rightPad}\n`;
  diagram += `        │                            │\n`;

  parsedMessages.forEach((m) => {
    const seq = m.tags['34'] || '?';
    const type = m.tags['35'] || '?';
    const name = m.msgTypeName || 'Message';
    const sender = m.tags['49'] || 'UNKNOWN';
    const target = m.tags['56'] || 'UNKNOWN';
    const isIntegrityPassed = m.isValid;
    const statusLabel = isIntegrityPassed ? '✓' : '✗';

    const msgLabel = `${name} (35=${type}) Seq:${seq} [${statusLabel}]`;

    if (sender === leftNode) {
      const arrowBody = `─── ${msgLabel} ───>`;
      diagram += `        │${arrowBody.padEnd(28, '─')}│\n`;
    } else if (sender === rightNode) {
      const arrowBody = `<─── ${msgLabel} ───`;
      diagram += `        │${arrowBody.padStart(28, '─')}│\n`;
    } else {
      const arrowBody = `─── ${msgLabel} ───`;
      diagram += `  (${sender} ➔ ${target}):\n`;
      diagram += `        │${arrowBody.padEnd(28, '─')}│\n`;
    }
    diagram += `        │                            │\n`;
  });
  
  diagram += `        ▼                            ▼\n`;
  diagram += `\`\`\`\n`;

  let summary = `### Multi-Message Session Log Audit Results\n`;
  summary += `- **Total Messages parsed**: ${parsedMessages.length}\n`;
  summary += `- **Session Senders**: \`${leftNode}\` ➔ \`${rightNode}\`\n\n`;
  
  if (seqWarnings.length > 0) {
    summary += `## Session & Sequence Diagnostics\n`;
    summary += seqWarnings.join('\n') + `\n\n`;
  } else {
    summary += `## Session & Sequence Diagnostics\n`;
    summary += `✓ All parsed sequence numbers are sequential and Logon flow order is correct.\n\n`;
  }

  if (integrityWarnings.length > 0) {
    summary += `## Message Integrity Diagnostics\n`;
    summary += integrityWarnings.join('\n') + `\n\n`;
  } else {
    summary += `## Message Integrity Diagnostics\n`;
    summary += `✓ All message BodyLengths and Checksums are structurally valid.\n\n`;
  }

  summary += diagram;
  
  const table = parsedMessages.map((m, idx) => [
    `Msg #${idx + 1} (Seq:${m.tags['34'] || '?'})`,
    m.tags['35'] || '?',
    m.msgTypeName || 'Unknown',
    m.isValid ? 'Valid' : 'Invalid'
  ]);

  return {
    answer: summary + `\n\n*Response resolved by AURA (Offline log stream audit).*`,
    table: table
  };
}

// Fetch market data via yfinance for context
async function getMarketData(symbol) {
  try {
    const quote = await yahooFinance.quote(symbol);
    return quote?.regularMarketPrice 
      ? `Market Quote: Current Price of ${symbol} is ${quote.regularMarketPrice} ${quote.currency || 'USD'}.`
      : "";
  } catch {
    return "";
  }
}

// Direct REST API call to Google Gemini 2.5 Flash
async function queryGemini(prompt, apiKey, systemInstruction = "", history = []) {
  if (!apiKey) {
    return {
      answer: "[Warning] Gemini API key not found.",
      connected: false
    };
  }

  // The key travels in a header, never in the URL, so it cannot end up in access / proxy logs.
  const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

  const body = {
    contents: [
      ...history.map((h) => ({ role: h.role === "user" ? "user" : "model", parts: [{ text: h.text }] })),
      { role: "user", parts: [{ text: prompt }] },
    ],
  };

  if (systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: systemInstruction }]
    };
  }

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      return {
        answer: `[Warning] Gemini API request failed: ${errorData.error?.message || res.statusText}`,
        connected: false
      };
    }

    const data = await res.json();
    const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    
    return {
      answer: candidateText || "[Warning] Model returned empty response.",
      connected: true
    };
  } catch (err) {
    return {
      answer: `[Warning] Failed to reach Gemini servers: ${err.message}`,
      connected: false
    };
  }
}

function sanitizeQueryForNumbers(text) {
  if (!text) return "";
  // Remove FIX version strings like FIX.4.2, FIX 4.2, FIX42, FIXT.1.1, FIX50SP2
  let sanitized = text.replace(/(FIX|FIXT)\.?\s*\d+\.\d+(\s*SP\s*\d+)?/gi, "");
  sanitized = sanitized.replace(/(FIX|FIXT)\.?\s*\d{2}/gi, "");
  // Remove any remaining decimals (like 4.2 or 1.1) to avoid matching their components as tags
  sanitized = sanitized.replace(/\d+\.\d+/g, "");
  return sanitized;
}

function getClosestSpec(versionStr) {
  if (FIX_SPECS[versionStr]) {
    return { spec: FIX_SPECS[versionStr], actualVersion: versionStr, isExact: true };
  }
  // Fallbacks
  if (versionStr.startsWith("FIX.4.")) {
    return { spec: FIX_SPECS["FIX.4.4"], actualVersion: "FIX.4.4", fallbackFrom: versionStr };
  }
  if (versionStr.startsWith("FIX.5.")) {
    return { spec: FIX_SPECS["FIX.5.0"], actualVersion: "FIX.5.0", fallbackFrom: versionStr };
  }
  return { spec: FIX_SPECS["FIX.4.4"], actualVersion: "FIX.4.4", fallbackFrom: versionStr };
}

function lookupTagInSpec(tagNum, spec) {
  if (!spec || !Array.isArray(spec.fields)) return null;
  return spec.fields.find(f => String(f.tag) === String(tagNum));
}

function lookupFieldNameInSpec(fieldName, spec) {
  if (!spec || !Array.isArray(spec.fields)) return null;
  const lowerName = fieldName.toLowerCase();
  return spec.fields.find(f => f.name.toLowerCase() === lowerName);
}

function tryModelAwarenessLookup(queryText, hasApiKey) {
  const q = queryText.toLowerCase();
  
  const aboutAura = q.includes("what is aura") || 
                    q.includes("who is aura") || 
                    q.includes("tell me about aura") ||
                    q.includes("about the app") ||
                    (q.includes("who are you") && !q.includes("gemini")) ||
                    (q.includes("what are you") && !q.includes("gemini"));
                    
  const aboutModel = q.includes("what model") || 
                     q.includes("which model") || 
                     q.includes("what ai") || 
                     q.includes("model are you using") || 
                     q.includes("are you gemini") || 
                     q.includes("active model");

  if (aboutAura || aboutModel) {
    const activeModelName = hasApiKey ? "Google Gemini 2.5 Flash" : "AURA Offline Intelligence Engine";
    let text = `### Model Information\n` +
               `I am **AURA** (AUgmented Response Agent), your intelligent companion for FIX protocol diagnostics.\n\n` +
               `- **Current Active Engine**: **${activeModelName}**\n` +
               `- **How I work**:\n` +
               `  - **AURA (Offline)**: If no API key is provided, I answer on the FIXify server from its own FIX dictionaries, without sending your question to any AI service, using structured FIX schemas, validation rulebooks, and status translation tables. Your data never leaves your device.\n` +
               `  - **Gemini (Online)**: If a Gemini API key is configured in your settings, I utilize Google Gemini 2.5 Flash to answer complex questions, summarize logs, and simulate counterparties.\n\n`;
    
    if (hasApiKey) {
      text += `Since you have provided a Gemini API key, I am currently leveraging **Google Gemini 2.5 Flash** for richer explanations, but I still use AURA's local database for fast tag references.`;
    } else {
      text += `You are currently using **AURA** in offline mode. For more advanced AI explanations, you can configure a Gemini API key in the top-right Settings drawer.`;
    }
    
    return text;
  }
  
  return null;
}

/** What the loaded custom dialect says about a question, or null. */
function dialectAnswer(query, dialect) {
  if (!dialect?.fields?.length) return null;
  if (/\b(dialect|custom)\b/i.test(query) && /\b(list|all|show|which|enums?|values?)\b/i.test(query) && !/\btag\s+\d/i.test(query)) {
    const shown = dialect.fields.slice(0, 40).map((f) => {
      const values = (f.values ?? []).slice(0, 6).map((v) => `\`${v.enum}\` ${v.description}`).join(", ");
      return `- **${f.name} (${f.tag})**${values ? `: ${values}` : ""}`;
    });
    return `Your custom dialect has ${dialect.fields.length} field${dialect.fields.length === 1 ? "" : "s"}:\n\n${shown.join("\n")}${dialect.fields.length > 40 ? `\n- and ${dialect.fields.length - 40} more` : ""}`;
  }
  return mentionsDialect(query, dialect) ? tryLocalLookup(query, dialect) : null;
}

/** True when the question names a tag or a field that the custom dialect defines. */
function mentionsDialect(query, dialect) {
  const words = new Set(query.toLowerCase().split(/[^a-z0-9_]+/));
  return dialect.fields?.some((f) => words.has(String(f.tag)) || words.has(String(f.name).toLowerCase()));
}

// Local offline tag dictionary lookups
function tryLocalLookup(query, customDialect) {
  let q = query.trim();
  // Preprocess to split word-number transitions (e.g. tag44 -> tag 44, fix4.3 -> fix 4.3)
  q = q.replace(/([a-zA-Z])(\d)/g, "$1 $2").replace(/(\d)([a-zA-Z])/g, "$1 $2");
  
  const getCustomField = (tagOrName) => {
    if (customDialect && Array.isArray(customDialect.fields)) {
      const isTag = /^\d+$/.test(tagOrName);
      return customDialect.fields.find(f => 
        isTag ? String(f.tag) === String(tagOrName) : f.name.toLowerCase() === tagOrName.toLowerCase()
      );
    }
    return null;
  };

  const detectedVer = detectVersion(q);
  let specInfo = null;
  if (detectedVer) {
    specInfo = getClosestSpec(detectedVer);
  }
  
  // 1. Tag-Value pair: e.g. "35=D" or "Side=1" (supports substring matches like "what is 35=D")
  const tagValMatch = q.match(/(?:^|\b)([a-zA-Z0-9_]+)\s*=\s*([^=|?\s]+)/);
  if (tagValMatch) {
    let tagOrName = tagValMatch[1].trim();
    let val = tagValMatch[2].trim();
    // Strip trailing parentheses and punctuation (like ), ., ?, !, etc.)
    val = val.replace(/[).,?!;\s]+$/, '');
    
    // Check custom dialect first
    const customField = getCustomField(tagOrName);
    if (customField) {
      const tagName = customField.name;
      const enumVal = customField.values?.find(v => String(v.enum) === String(val));
      const meaning = enumVal ? enumVal.description : null;
      const src = `custom XML dialect (${customDialect.version})`;
      if (meaning) {
        return `Tag ${customField.tag} (${tagName}) = ${val} (${meaning})\n\nThis definition comes from your uploaded ${src}.`;
      } else {
        return `Tag ${customField.tag} (${tagName}) = ${val}\n\nThis tag is defined in your uploaded ${src}, but no enum description was found for value "${val}".`;
      }
    }
    
    // Check version-specific spec if detected
    if (specInfo) {
      const specField = specInfo.spec.fields.find(f => 
        /^\d+$/.test(tagOrName) 
          ? String(f.tag) === String(tagOrName) 
          : f.name.toLowerCase() === tagOrName.toLowerCase()
      );
      if (specField) {
        const enumVal = specField.values?.find(v => String(v.enum) === String(val));
        const meaning = enumVal ? enumVal.description : null;
        let verLabel = specInfo.fallbackFrom 
          ? `${specInfo.fallbackFrom} (showing spec from ${specInfo.actualVersion})`
          : specInfo.actualVersion;
          
        let response = "";
        if (meaning) {
          response = `Tag ${specField.tag} (${specField.name}) = ${val} (${meaning})\n\nThis definition is from the ${verLabel} specification.`;
        } else {
          response = `Tag ${specField.tag} (${specField.name}) = ${val}\n\nThis tag is defined in ${verLabel}, but no enum description was found for value "${val}".`;
        }
        
        const descObj = getTagDescription(specField.tag);
        if (descObj) {
          response += `\n\n**Description**:\n${descObj.description}`;
        }
        return response;
      }
    }
    
    // Fallback: Global standard lookups
    let tag = /^\d+$/.test(tagOrName) ? tagOrName : null;
    if (!tag) {
      const entry = Object.entries(FIX_TAGS).find(([t, name]) => name.toLowerCase() === tagOrName.toLowerCase());
      if (entry) {
        tag = entry[0];
      }
    }
    if (tag) {
      const tagName = FIX_TAGS[tag];
      const enums = FIX_VALUES[tag];
      const meaning = enums ? (enums[val] || enums[Number(val)]) : null;
      
      let response = "";
      if (meaning) {
        response = `Tag ${tag} (${tagName}) = ${val} (${meaning})\n\nThis is a standard FIX tag-value definition.`;
      } else {
        response = `Tag ${tag} (${tagName}) = ${val}\n\nThis is a standard FIX tag, but no specific local enum mapping was found for value "${val}".`;
      }
      
      const descObj = getTagDescription(tag);
      if (descObj) {
        response += `\n\n**Description**:\n${descObj.description}`;
        if (descObj.note) {
          response += `\n\n**Usage Note**:\n${descObj.note}`;
        }
      }
      return response;
    }
  }

  // 2. Single Tag Number match: e.g. "tag 107", "what is 107", or exactly "107"
  const sanitizedQ = sanitizeQueryForNumbers(q);
  const allNums = sanitizedQ.match(/\b\d+\b/g) || [];
  if (allNums.length === 1) {
    const singleNum = allNums[0];
    const customField = getCustomField(singleNum);
    if (customField) {
      let response = `Tag ${singleNum} represents "${customField.name}" in your custom XML dialect.\n- Type: ${customField.type}`;
      if (customField.values && customField.values.length > 0) {
        response += `\n\nAllowed enum values:\n` + 
          customField.values.map(v => `- ${v.enum}: ${v.description}`).join('\n');
      }
      return response;
    }
    
    // Check version-specific spec if detected
    if (specInfo) {
      const specField = lookupTagInSpec(singleNum, specInfo.spec);
      if (specField) {
        let verLabel = specInfo.fallbackFrom 
          ? `${specInfo.fallbackFrom} (showing spec from ${specInfo.actualVersion})`
          : specInfo.actualVersion;
        let response = `### Tag ${singleNum} [${verLabel}]\n` +
                       `- **Field Name**: **${specField.name}**\n` +
                       `- **Data Type**: \`${specField.type || "N/A"}\``;
        
        const descObj = getTagDescription(singleNum);
        if (descObj) {
          response += `\n\n**Description**:\n${descObj.description}`;
          if (descObj.note) {
            response += `\n\n**Usage Note**:\n${descObj.note}`;
          }
        }
        
        if (Array.isArray(specField.values) && specField.values.length > 0) {
          response += `\n\n**Allowed Enum Values (${verLabel})**:\n` +
            specField.values.map(v => `- \`${v.enum}\`: ${v.description}`).join('\n');
        }
        return response;
      }
    }

    // Fallback: Global standard lookup
    const tagName = FIX_TAGS[singleNum];
    if (tagName) {
      let response = `Tag ${singleNum} represents the field "${tagName}".`;
      
      const descObj = getTagDescription(singleNum);
      if (descObj) {
        response += `\n\n**Description**:\n${descObj.description}`;
        if (descObj.note) {
          response += `\n\n**Usage Note**:\n${descObj.note}`;
        }
      }
      
      const enums = FIX_VALUES[singleNum];
      if (enums) {
        response += `\n\nAllowed enum values:\n` + 
          Object.entries(enums).map(([val, name]) => `- ${val}: ${name}`).join('\n');
      }
      return response;
    }
  }

  // 3. Exact Field Name search: e.g. "Side"
  const cleanQ = sanitizedQ.replace(/tag\s*/gi, "").trim();
  const customField = getCustomField(cleanQ);
  if (customField) {
    let response = `Field "${customField.name}" is Tag ${customField.tag} in your custom XML dialect.\n- Type: ${customField.type}`;
    if (customField.values && customField.values.length > 0) {
      response += `\n\nAllowed enum values:\n` + 
        customField.values.map(v => `- ${v.enum}: ${v.description}`).join('\n');
    }
    return response;
  }
  
  // Check version-specific spec if detected
  if (specInfo) {
    const specField = lookupFieldNameInSpec(cleanQ, specInfo.spec);
    if (specField) {
      let verLabel = specInfo.fallbackFrom 
        ? `${specInfo.fallbackFrom} (showing spec from ${specInfo.actualVersion})`
        : specInfo.actualVersion;
      let response = `### Field "${specField.name}" [${verLabel}]\n` +
                     `- **Tag Number**: **${specField.tag}**\n` +
                     `- **Data Type**: \`${specField.type || "N/A"}\``;
      
      const descObj = getTagDescription(specField.tag);
      if (descObj) {
        response += `\n\n**Description**:\n${descObj.description}`;
      }
      
      if (Array.isArray(specField.values) && specField.values.length > 0) {
        response += `\n\n**Allowed Enum Values (${verLabel})**:\n` +
          specField.values.map(v => `- \`${v.enum}\`: ${v.description}`).join('\n');
      }
      return response;
    }
  }

  // Fallback: Global standard lookup
  const foundTag = Object.entries(FIX_TAGS).find(([tag, name]) => name.toLowerCase() === cleanQ.toLowerCase());
  if (foundTag) {
    const [tag, name] = foundTag;
    let response = `Field "${name}" is represented by Tag ${tag}.`;
    
    const descObj = getTagDescription(tag);
    if (descObj) {
      response += `\n\n**Description**:\n${descObj.description}`;
      if (descObj.note) {
        response += `\n\n**Usage Note**:\n${descObj.note}`;
      }
    }
    
    const enums = FIX_VALUES[tag];
    if (enums) {
      response += `\n\nAllowed enum values:\n` + 
        Object.entries(enums).map(([val, valName]) => `- ${val}: ${valName}`).join('\n');
    }
    return response;
  }

  return null;
}

/* --- Advanced Offline Query Upgrades ------------------------------------- */

export async function POST(req) {
  // Callers who bring their own key get a normal limit; anyone riding the server's key gets a tight one.
  const usesServerKey = !req.headers.get("x-gemini-key");
  const limited = rateLimit(req, usesServerKey ? "interpreter-server-key" : "interpreter", { limit: usesServerKey ? 10 : 40 });
  if (limited) return limited;

  try {
    const { query, customDialect: rawDialect, history: rawHistory } = await readJson(req, 512 * 1024);
    // The dialect is client-supplied and ends up inside the LLM prompt: rebuild it from known fields with caps.
    // An invalid dialect is ignored (the query still runs) rather than rejected.
    let customDialect = null;
    if (rawDialect && typeof rawDialect === "object") {
      const checked = validateDialect(JSON.stringify(rawDialect));
      if (checked.ok) customDialect = JSON.parse(checked.value);
    }
    if (typeof query !== "string" || !query.trim()) return jsonError("A non-empty query is required.", 400);
    if (query.length > 20000) return jsonError("Query is longer than 20,000 characters.", 413);

    // The last few turns, so a follow-up such as "when is it required?" makes sense.
    const history = (Array.isArray(rawHistory) ? rawHistory : [])
      .filter((h) => h && typeof h.text === "string" && (h.role === "user" || h.role === "bot"))
      .slice(-6)
      .map((h) => ({ role: h.role, text: h.text.slice(0, 2000) }));
    const previous = history.filter((h) => h.role === "user").at(-1)?.text ?? "";

    // Extract Gemini API key from client request header, fallback to server process env
    const clientKey = req.headers.get("x-gemini-key");
    const apiKey = clientKey || process.env.GEMINI_API_KEY || "";

    // Build Schema-Aware Custom Dialect Context
    let dialectContext = "";
    if (customDialect && Array.isArray(customDialect.fields) && customDialect.fields.length > 0) {
      dialectContext = "\n\nYou are also aware of a custom uploaded QuickFIX XML dialect schema loaded in the workspace (Version: " + customDialect.version + "). " +
        "Here are the custom fields and tags defined in this dialect. Use them to override or augment standard FIX definitions when appropriate:\n" +
        customDialect.fields.map(f => {
          let desc = `- Tag ${f.tag}: ${f.name} (Type: ${f.type})`;
          if (f.values && f.values.length > 0) {
            desc += ` [Allowed values: ${f.values.map(v => `${v.enum}=${v.description}`).join(', ')}]`;
          }
          return desc;
        }).join('\n') + "\n\nUse this custom schema context to answer any questions about custom tags or enums in this session.";
    }

    const systemInstruction = 
      "You are AURA, the assistant inside FIXify, specialized in the FIX (Financial Information eXchange) protocol. " +
      "You help developers, traders, and QA engineers analyze FIX messages, troubleshoot trading session logs, " +
      "explain tag numbers, data types, and enum values, and audit conformance flows. " +
      "Answer the question in the first sentence, then add only the details that help. Use short bullets, name fields as Name (tag) and show values as `tag=value`. " +
      "If the answer depends on the FIX version or the counterparty, say so. If you are not sure, say that instead of guessing. Do not invent tags. " +
      "Text marked as reference notes comes from FIXify's FIX dictionary: prefer it when it answers the question. Use headings, bold, bullets and code only, no tables. If a FIX message table is provided, " +
      "explain the transaction flow and highlight any fields that might indicate errors or mismatches. " +
      "You are highly knowledgeable about asset class mapping in the FIX protocol: " +
      "- Equities: mapped via Product (Tag 460=5), SecurityType (Tag 167=CS), Symbol (Tag 55), SecurityID (Tag 48), and SecurityIDSource (Tag 22). " +
      "- Futures: mapped via Product (Tag 460=2), SecurityType (Tag 167=FUT), MaturityMonthYear (Tag 200 in YYYYMM format), MaturityDate (Tag 541 in YYYYMMDD format), and ContractMultiplier (Tag 231). " +
      "- Forex Spot & Forwards: mapped via Product (Tag 460=4), SecurityType (Tag 167=SPOT or FOR), SettlType (Tag 63, where C indicates Forward), and value date SettlDate (Tag 64 in YYYYMMDD format). " +
      "- Forex Swaps: mapped via SecurityType (Tag 167=FXSWAP) and double legs via OrderQty2 (Tag 192) and FutSettDate2 (Tag 193) for pre-FIX 4.4, or Leg Groups (starting with NoLegs Tag 555) for FIX 4.4+. " +
      "- Fixed Income / Debt: mapped via Product (Tag 460=3/6/11), SecurityType (Tag 167=TBOND/CORP), YieldType (Tag 235), and Yield (Tag 236)." +
      dialectContext;

    let table = null;
    let answer = "";
    let hfConnected = false;
    let related = [];

    const hasApiKey = !!apiKey.trim();

    if (hasApiKey) {
      // Direct path: Use Gemini AI to answer queries
      if (looksLikeFIX(query)) {
        const parsed = validateFIXMessage(query);
        if (parsed) {
          table = parsed.tagList.map(t => [t.tag, t.val, t.name, t.meaning]);
          
          const symbol = parsed.tags['55'];
          let marketInfo = "";
          if (symbol) {
            marketInfo = await getMarketData(symbol);
          }

          const prompt = 
            `Please provide a professional, concise summary of this parsed FIX message.\n\n` +
            `Raw Message: ${query}\n` +
            `Parsed Tag Table:\n` +
            `${table.map(([t, val, name, meaning]) => `Tag ${t} (${name}) = ${val} (${meaning})`).join("\n")}\n\n` +
            (marketInfo ? `${marketInfo}\n\n` : "") +
            `Check if the message contains any validation errors or warnings: ` +
            `${parsed.isValid ? "None (Checksum and BodyLength are correct)" : parsed.errors.join("; ")}.`;

          const geminiRes = await queryGemini(prompt, apiKey, systemInstruction);
          answer = geminiRes.answer;
          hfConnected = geminiRes.connected;
          
          const routingAnalysis = analyzeSessionRouting(parsed);
          const responsePayload = generateResponsePayload(parsed);
          
          if (routingAnalysis) {
            answer += `\n\n${routingAnalysis}`;
          }
          if (responsePayload) {
            answer += `\n\n### Proposed Counterpart Response (FIXi Intelligent Simulator)\n` +
              `${responsePayload.explanation}\n\n` +
              `**Expected Response**: \`${responsePayload.respMsgTypeName}\` (MsgType 35=${responsePayload.rawResponse.match(/35=([^|]+)/)?.[1] || ''})\n` +
              `\`\`\`\n` +
              `${responsePayload.rawResponse}\n` +
              `\`\`\``;
          }
        } else {
          answer = "[Warning] Failed to parse FIX message structure.";
        }
      } else {
        const modelAwareness = tryModelAwarenessLookup(query, true);
        if (modelAwareness) {
          answer = modelAwareness + `\n\n*Response resolved by AURA.*`;
        } else {
          // A custom dialect can redefine a tag, so its meaning goes first.
          const custom = dialectAnswer(query, customDialect);
          const own = custom ? { answer: custom, related: [], known: true } : answerQuestion(query, { previous });
          const prompt = own.known ? `${query}\n\nReference notes:\n${own.answer}` : query;
          const geminiRes = await queryGemini(prompt, apiKey, systemInstruction, history);
          hfConnected = geminiRes.connected;
          related = own.known ? own.related : [];
          // Gemini could not be reached: AURA's own answer is better than an error.
          answer = geminiRes.connected || !own.known ? geminiRes.answer : `${own.answer}\n\n*Gemini did not answer, so this comes from AURA's own FIX notes. ${geminiRes.answer.replace("[Warning] ", "")}*`;
        }
      }
    } else {
      // Offline fallback: Highly detailed local lookups
      if (looksLikeFIX(query)) {
        const fixLines = query.split("\n").map(l => l.trim()).filter(l => /^8=FIX\./.test(l));
        if (fixLines.length > 1) {
          const auditResult = auditMultiMessageStream(fixLines);
          answer = auditResult.answer;
          table = auditResult.table;
        } else {
          const parsed = validateFIXMessage(query);
          if (parsed) {
            table = parsed.tagList.map(t => [t.tag, t.val, t.name, t.meaning]);
            const version = parsed.tags['8'] || 'Unknown';
            const msgType = parsed.tags['35'] || 'Unknown';
            const msgTypeName = parsed.msgTypeName || 'Unknown';
            const validationStatus = parsed.isValid ? 'Passed' : 'Failed';
            const validationDetails = parsed.isValid ? 'Checksum and BodyLength are correct.' : parsed.errors.map((e) => e.replace(/\.$/, '')).join('; ');
            
            const routingAnalysis = analyzeSessionRouting(parsed);
            const responsePayload = generateResponsePayload(parsed);
            
            let additionalDetails = "";
            if (routingAnalysis) {
              additionalDetails += `\n\n${routingAnalysis}`;
            }
            if (responsePayload) {
              additionalDetails += `\n\n### Proposed Counterpart Response (FIXi Intelligent Simulator)\n` +
                `${responsePayload.explanation}\n\n` +
                `**Expected Response**: \`${responsePayload.respMsgTypeName}\` (MsgType 35=${responsePayload.rawResponse.match(/35=([^|]+)/)?.[1] || ''})\n` +
                `\`\`\`\n` +
                `${responsePayload.rawResponse}\n` +
                `\`\`\``;
            }

            let singleDiagram = "";
            const sender = parsed.tags['49'] || 'CLIENT';
            const target = parsed.tags['56'] || 'BROKER';
            const seq = parsed.tags['34'] || '?';
            const type = parsed.tags['35'] || '?';
            const name = parsed.msgTypeName || 'Message';
            const statusLabel = parsed.isValid ? '✓' : '✗';
            
            singleDiagram = `\n\n### Visual Message Flow\n` +
              `\`\`\`text\n` +
              `   ${sender.padEnd(12, ' ')}                ${target.padStart(12, ' ')}\n` +
              `        │                            │\n` +
              `        │─── ${name} (35=${type}) Seq:${seq} [${statusLabel}] ───>│\n` +
              `        │                            │\n` +
              `        ▼                            ▼\n` +
              `\`\`\``;

            answer = `### Parsed FIX Message Details\n` +
              `- **Protocol Version**: ${version}\n` +
              `- **Message Type**: \`${msgType}\` (${msgTypeName})\n` +
              `- **Integrity Check**: **${validationStatus}** (${validationDetails})` +
              additionalDetails +
              singleDiagram + `\n\n` +
              `*Response resolved by AURA.*`;
          } else {
            answer = `[Warning] Failed to parse FIX message structure.\n\n` +
              `*Response resolved by AURA.*`;
          }
        }
      } else {
        if (isGreeting(query)) {
          answer = `Hello! I am **AURA** (AUgmented Response Agent), your offline FIX protocol diagnostics companion. 

How can I help you today? You can:
- Look up specific FIX tags (e.g. "what is tag 35" or "explain tag 49")
- Search message schemas (e.g. "Logon schema" or "ExecutionReport fields")
- Audit conditional validation rules (e.g. "when is price required?")
- Look up session rejection codes (e.g. "rejection reason 5" or "373=5")
- Paste a raw FIX message string (starting with \`8=FIX.\`) to run structural validations, routing audits, and counterpart response simulations.

*Response resolved by AURA.*`;
        } else {
          const modelAwareness = tryModelAwarenessLookup(query, false);
          if (modelAwareness) {
            answer = modelAwareness + `\n\n*Response resolved by AURA.*`;
          } else {
            const custom = dialectAnswer(query, customDialect);
            if (custom) {
              answer = custom;
            } else {
              const own = answerQuestion(query, { previous });
              answer = own.answer;
              related = own.related;
            }
          }
        }
      }
    hfConnected = false;
  }

    return NextResponse.json({ answer, table, hfConnected, related });
  } catch (err) {
    logError("interpreter", err);
    return NextResponse.json({ 
      answer: "Something went wrong while answering. Please try again.", 
      table: null, 
      hfConnected: false 
    }, { status: 500 });
  }
}
