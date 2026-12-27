'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Binary, Check, Copy, Cpu, Download, Info, ListTree, Minus, Pencil, Play, Plus, RotateCcw, Upload } from 'lucide-react';
import Dialog from '@/components/Dialog';
import DropArea from '@/components/DropArea';
import Panel from '@/components/Panel';
import RowPager from '@/components/RowPager';
import SampleButton from '@/components/SampleButton';
import SohVisualizer from '@/components/SohVisualizer';
import SourceBox from '@/components/SourceBox';
import Stats from '@/components/Stats';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { bytesToHex, hexToBytes } from '@/lib/binaryCodec';
import { PRESETS } from '@/lib/binaryPresets';
import { byteOwners, decodeMessage, encodeMessage, fieldKey, fileToHex, MAX_PAYLOAD_BYTES, shownValue, toFix } from '@/lib/binaryView';
import { copyText } from '@/lib/copyText';
import { loadRemembered, useRememberLog } from '@/lib/rememberedLog';
import FieldDetails from './FieldDetails';
import HexView, { FieldBar } from './HexView';
import { PLAIN_TEXT } from '@/lib/plainText';

const ENCODINGS = [['sbe', 'SBE (Simple Binary Encoding)'], ['fast', 'FAST (FIX Adapted for Streaming)'], ['ascii_hex', 'Plain FIX, written as hex']];
const SHORT = { sbe: 'SBE', fast: 'FAST', ascii_hex: 'FIX' };
const SAMPLE_SCHEMA = { sbe: PRESETS.sbe_cme.schema, fast: PRESETS.fast_opra.schema, ascii_hex: '' };
const isSampleSchema = (xml) => !xml.trim() || Object.values(PRESETS).some((p) => p.schema === xml);
const EMPTY = { encoding: 'sbe', hex: '', xml: '', xmlName: '', preset: '', decode: false };

function Help({ onClose }) {
  const parts = [
    ['What is SBE?', 'Simple Binary Encoding puts every field at a fixed place in the message, so a machine can read it without searching. CME MDP 3.0 and B3 use it. The schema says which bytes hold which field.'],
    ['What is FAST?', 'FIX Adapted for Streaming leaves out what the receiver can work out. A presence map at the start has one bit per such field: 1 means the field is in the message, 0 means it is copied, counted up or set to its default.'],
    ['Decode a message', 'Paste its bytes as hex or open a file, choose the encoding, paste or open the schema, and press Decode. From then on every change is decoded at once.'],
    ['Look at a field', 'Click it in the bar, in the bytes or in the table. Its position, bits and value open beside the results.'],
    ['Change a field', 'Set a new value or new bytes in the details, double-click a single byte, or press Edit values above the table to change several fields and encode them together.'],
  ];
  return <Dialog title="How the Binary Decoder works" icon={Info} onClose={onClose}>{parts.map(([title, text]) => <div key={title} className="space-y-1 text-sm"><h3 className="font-semibold">{title}</h3><p className="text-[var(--text-muted)]">{text}</p></div>)}</Dialog>;
}

export default function BinaryDecoderPage() {
  const [input, setInput] = useState(EMPTY);
  const [mode, setMode] = useState('paste');
  const [note, setNote] = useState('');
  const [history, setHistory] = useState(1);
  const [selected, setSelected] = useState(null); // index in `rows`
  const [hovered, setHovered] = useState(null);
  const [edits, setEdits] = useState(null); // values being edited in the table, or null
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState(false);
  const [help, setHelp] = useState(false);
  const [restored, setRestored] = useState(false);
  const schemaFile = useRef(null);
  const { encoding, hex, xml } = input;

  const change = useCallback((patch) => {
    setInput((now) => ({ ...now, ...patch }));
    setEdits(null);
    setProblem('');
  }, []);
  /** Another message altogether, so nothing that was selected in the old one applies. */
  const open = useCallback((next, message = '') => {
    change(next);
    setSelected(null);
    setHovered(null);
    setNote(message);
  }, [change]);

  // The message stays after a reload.
  useRememberLog('binary-decoder', useMemo(() => (input.hex || !isSampleSchema(input.xml) ? { name: 'Binary message', text: JSON.stringify(input) } : null), [input]), restored);
  useEffect(() => {
    let active = true;
    loadRemembered('binary-decoder').then((kept) => {
      if (!active) return;
      try {
        if (kept) setInput((now) => (now.hex ? now : { ...EMPTY, ...JSON.parse(kept.text) }));
      } catch {}
      setRestored(true);
    });
    return () => { active = false; };
  }, []);

  const source = useDeferredValue(input);
  const read = useMemo(() => {
    try {
      return { bytes: hexToBytes(source.hex) };
    } catch (e) {
      return { bytes: [], error: e.message };
    }
  }, [source.hex]);
  const { bytes } = read;
  const decoded = useMemo(() => {
    if (!source.decode || !bytes.length) return null;
    try {
      return { result: decodeMessage(bytes, { encoding: source.encoding, xml: source.xml, history }) };
    } catch (e) {
      return { error: e.message };
    }
  }, [source.decode, source.encoding, source.xml, bytes, history]);
  const result = decoded?.result;
  const rows = useMemo(() => (result ? [...result.header, ...result.fields] : []), [result]);
  const owners = useMemo(() => byteOwners(bytes.length, rows), [bytes, rows]);
  const fix = useMemo(() => {
    try {
      return result ? toFix(result, source.encoding) : '';
    } catch {
      return '';
    }
  }, [result, source.encoding]);

  const headers = result?.header.length || 0;
  const row = selected === null ? null : rows[selected];
  const error = read.error || decoded?.error;
  const warnings = result?.warnings || [];

  const openPreset = (key) => open({ encoding: PRESETS[key].encoding, xml: PRESETS[key].schema, xmlName: '', hex: PRESETS[key].payload, preset: key, decode: true });
  const openFile = async (file) => {
    if (!file) return;
    try {
      const next = fileToHex(new Uint8Array(await file.slice(0, MAX_PAYLOAD_BYTES).arrayBuffer()));
      open({ hex: next, preset: '', decode: encoding === 'ascii_hex' || Boolean(xml.trim()) }, file.size > MAX_PAYLOAD_BYTES ? `${file.name} is ${(file.size / 1048576).toFixed(1)} MB. Only its first 2 MB was read; split the capture into single messages to decode all of it.` : '');
      setMode('paste');
    } catch {
      setProblem(`${file.name} could not be read.`);
    }
  };
  const openSchema = async (file) => {
    if (!file) return;
    try {
      change({ xml: await file.text(), xmlName: file.name });
    } catch {
      setProblem(`${file.name} could not be read.`);
    }
  };
  const setBytes = (at, values) => {
    const next = [...bytes];
    values.forEach((byte, i) => { next[at + i] = byte; });
    change({ hex: bytesToHex(next), preset: '' });
  };
  /** Throws when a value does not fit its field. */
  const encode = (values) => change({ hex: bytesToHex(encodeMessage(result, values, { encoding: source.encoding, xml: source.xml })), preset: '' });
  const download = () => {
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }));
    Object.assign(document.createElement('a'), { href: url, download: `${result?.messageName || 'message'}.bin` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const step = (by) => setSelected((now) => (now + by + rows.length) % rows.length);

  const left = (
    <>
      <SourceBox label="Message" mode={mode} onMode={setMode} actions={<SampleButton onClick={() => openPreset('sbe_cme')} />}>
        {mode === 'file' ? (
          <DropArea label="Binary file" title="Drop a binary message here, or click to choose one" hint=".bin, .dat or a .hex dump, up to 2 MB" className="min-h-44" onFiles={([file]) => openFile(file)} />
        ) : (
          <div className="space-y-1.5">
            <div className="flex min-h-7 items-center justify-between gap-2">
              <label htmlFor="hex" className="text-xs font-medium text-[var(--text-muted)]">Message bytes (hex)</label>
              {hex && !read.error && <button type="button" className="fx-btn-secondary fx-btn-sm" onClick={() => change({ hex: bytesToHex(hexToBytes(hex), ' ') })}>Tidy spacing</button>}
            </div>
            <textarea {...PLAIN_TEXT} id="hex" value={hex} rows={5} onChange={(e) => { change({ hex: e.target.value, preset: '' }); setNote(''); }} placeholder="Paste the bytes, for example 29 00 65 00 01 00" aria-invalid={Boolean(read.error)} className="fx-input w-full font-mono" />
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor="encoding" className="block text-xs font-medium text-[var(--text-muted)]">Encoding</label>
          {/* A schema of the user's own is kept; an example schema makes way for one that fits. */}
          <select id="encoding" value={encoding} onChange={(e) => open({ encoding: e.target.value, preset: '', ...(isSampleSchema(xml) && { xml: SAMPLE_SCHEMA[e.target.value], xmlName: '' }) })} className="fx-input w-full">
            {ENCODINGS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        <button type="button" disabled={!hex.trim() || input.decode} title={!hex.trim() ? 'Paste or open a message first' : input.decode ? 'Changes are decoded as you make them' : undefined} onClick={() => change({ decode: true })} className="fx-btn-primary w-full"><Play className="h-4 w-4" aria-hidden="true" /> Decode</button>
      </SourceBox>

      <PaneSection collapsible title="Examples">
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(PRESETS).map(([key, preset]) => <button key={key} type="button" aria-pressed={input.preset === key} onClick={() => openPreset(key)} className={`fx-btn-secondary fx-btn-sm ${input.preset === key ? '!border-[var(--primary)]' : ''}`}>{preset.name}</button>)}
        </div>
      </PaneSection>

      {encoding !== 'ascii_hex' && (
        <PaneSection
          collapsible title="Schema"
          actions={<button type="button" title="Open a schema file" aria-label="Open a schema file" onClick={() => schemaFile.current.click()} className="fx-icon-btn"><Upload aria-hidden="true" /></button>}
        >
          {input.xmlName && <p className="truncate text-xs text-[var(--text-muted)]">{input.xmlName}</p>}
          <textarea {...PLAIN_TEXT} aria-label="Schema (XML)" value={xml} rows={9} onChange={(e) => change({ xml: e.target.value, preset: '' })} placeholder={`Paste the ${SHORT[encoding]} schema (XML)`} className="fx-input w-full whitespace-pre font-mono" />
          <input ref={schemaFile} type="file" accept=".xml,.txt" hidden aria-label="Schema file" onChange={(e) => { openSchema(e.target.files[0]); e.target.value = ''; }} />
        </PaneSection>
      )}
    </>
  );

  return (
    <Workspace
      id="binary" icon={Cpu} title="Binary Decoder" description="See what every byte of an SBE, FAST or FIX message means, change it and encode it again."
      onInfo={() => setHelp(true)}
      actions={bytes.length > 0 && <>
        <button type="button" title="Copy the bytes as hex" aria-label="Copy the bytes as hex" className="fx-icon-btn" onClick={async () => { if (await copyText(bytesToHex(bytes, ' '))) { setCopied(true); setTimeout(() => setCopied(false), 1500); } }}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button>
        <button type="button" title="Download the bytes" aria-label="Download the bytes" className="fx-icon-btn" onClick={download}><Download aria-hidden="true" /></button>
        <button type="button" title="Reset" aria-label="Reset" className="fx-icon-btn" onClick={() => { open(EMPTY); setHistory(1); }}><RotateCcw aria-hidden="true" /></button>
      </>}
      left={left} leftTitle="Message" leftWidth={340}
      right={row && <FieldDetails key={`${selected} ${row.rawHex} ${row.raw}`} row={row} bytes={bytes} isHeader={selected < headers} onStep={step} onClose={() => setSelected(null)} onBytes={setBytes} onValue={(value) => encode({ [fieldKey(source.encoding, row, selected - headers)]: value })} />}
      rightTitle={null} rightWidth={320} onCloseRight={() => setSelected(null)}
    >
      <div className="space-y-2">
        {(error || problem || note || warnings.length > 0) && (
          <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 text-sm">
            <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${error || problem ? 'text-bad' : 'text-warn'}`} aria-hidden="true" />
            <div className="min-w-0 space-y-1 break-words">{[error, problem, note, ...warnings].filter(Boolean).map((text) => <p key={text}>{text}</p>)}</div>
          </div>
        )}
        {bytes.length > 0 && <>
          {result && <Stats items={[
            { label: 'Message', value: <span title={result.messageName}>{result.messageName}</span> },
            { label: 'Size', value: `${bytes.length.toLocaleString('en-US')} bytes` },
            { label: 'Fields', value: result.fields.length.toLocaleString('en-US') },
            { label: 'Check', value: warnings.length ? `${warnings.length} to look at` : 'No problems', tone: warnings.length ? 'warn' : undefined },
          ]} />}

          <Panel icon={Binary} title="Bytes">
            <div className="space-y-3">
              <FieldBar rows={rows} selected={selected} hovered={hovered} onHover={setHovered} onSelect={setSelected} />
              <HexView bytes={bytes} owners={owners} selected={selected} hovered={hovered} onHover={setHovered} onSelect={setSelected} onByte={(at, byte) => setBytes(at, [byte])} />
            </div>
          </Panel>
        </>}

        {result && <>
          <Panel
            flush icon={ListTree} title="Fields"
            actions={edits ? <>
              <button type="button" className="fx-btn-secondary fx-btn-sm" onClick={() => { setEdits(null); setProblem(''); }}>Cancel</button>
              <button type="button" className="fx-btn-primary fx-btn-sm" onClick={() => { try { encode(edits); } catch (e) { setProblem(e.message); } }}>Encode</button>
            </> : <button type="button" className="fx-btn-secondary fx-btn-sm" onClick={() => setEdits({})}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit values</button>}
          >
            <div className="overflow-x-auto">
              <table className="fx-table">
                <thead><tr><th>Tag</th><th>Field</th><th>Value</th><th>Position</th><th>Bytes</th></tr></thead>
                <tbody>
                  <RowPager items={rows} pageSize={200} colSpan={5} focusIndex={selected ?? -1}>
                    {(field, index) => {
                      const isHeader = index < headers;
                      const key = fieldKey(source.encoding, field, index - headers);
                      return (
                        <tr key={index} onMouseEnter={() => setHovered(index)} onMouseLeave={() => setHovered(null)} onClick={() => !edits && setSelected(index)} className={`cursor-pointer ${selected === index ? 'bg-[var(--shade-5)]' : hovered === index ? 'bg-[var(--card-hover)]' : ''}`}>
                          <td className="tabular-nums text-[var(--text-muted)]">{isHeader ? 'Header' : field.tag}</td>
                          <td><button type="button" aria-pressed={selected === index} className="cursor-pointer text-left font-medium" onClick={(e) => { e.stopPropagation(); setSelected(index); }}>{field.name.replace('Header: ', '')}</button></td>
                          <td className={`font-mono ${field.status === 'error' ? 'text-bad' : ''}`}>
                            {edits && !isHeader ? <input aria-label={`${field.name} value`} value={edits[key] ?? field.raw} onClick={(e) => e.stopPropagation()} onChange={(e) => setEdits({ ...edits, [key]: e.target.value })} className="fx-input w-52 font-mono" /> : field.status === 'error' ? 'Past the end' : shownValue(field)}
                          </td>
                          <td className="whitespace-nowrap tabular-nums text-[var(--text-muted)]">{field.size ? `${field.offset}${field.size > 1 ? `–${field.offset + field.size - 1}` : ''}` : 'Not sent'}</td>
                          <td className="max-w-64 truncate font-mono text-[var(--text-muted)]" title={field.rawHex}>{field.size ? field.rawHex : ''}</td>
                        </tr>
                      );
                    }}
                  </RowPager>
                </tbody>
              </table>
            </div>
          </Panel>

          {source.encoding === 'fast' && (
            <Panel
              collapsible title="Presence map"
              actions={<div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                Message number before this one
                <button type="button" title="One lower" aria-label="One lower" disabled={history <= 1} onClick={() => setHistory(history - 1)} className="fx-icon-btn"><Minus aria-hidden="true" /></button>
                <output className="min-w-5 text-center font-mono text-sm text-[var(--foreground)]">{history}</output>
                <button type="button" title="One higher" aria-label="One higher" onClick={() => setHistory(history + 1)} className="fx-icon-btn"><Plus aria-hidden="true" /></button>
              </div>}
            >
              <ul className="flex flex-wrap gap-1.5">
                {result.pmap.map((bit) => (
                  <li key={bit.bitIndex} className="flex min-w-36 items-center gap-2.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-sm">
                    <span className={`flex h-7 w-7 items-center justify-center rounded-md font-mono ${bit.isPresent ? 'bg-[var(--primary)] text-[var(--background)]' : 'bg-[var(--card-hover)] text-[var(--text-muted)]'}`}>{bit.isPresent ? 1 : 0}</span>
                    <span><span className="block font-medium">{bit.field}</span><span className="block text-xs text-[var(--text-muted)]">Bit {bit.bitIndex}, {bit.isPresent ? 'sent' : { copy: 'copied', increment: 'counted up', default: 'default value' }[bit.operator] || 'left out'}</span></span>
                  </li>
                ))}
              </ul>
              {!result.pmap.length && <p className="text-sm text-[var(--text-muted)]">No field of this message uses the presence map.</p>}
            </Panel>
          )}

          {fix && <Panel collapsible title="The same message as FIX"><SohVisualizer content={fix} /></Panel>}
        </>}
      </div>

      {!bytes.length && !read.error && (
        <EmptyState icon={Cpu} title="Decode a binary message" onExample={() => openPreset('sbe_cme')}>Paste hex or open a file. The bytes and the fields appear here, linked to each other.</EmptyState>
      )}
      {help && <Help onClose={() => setHelp(false)} />}
    </Workspace>
  );
}
