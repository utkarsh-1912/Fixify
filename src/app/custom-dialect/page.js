'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Library, Trash2 } from 'lucide-react';
import Dialog from '@/components/Dialog';
import DropArea from '@/components/DropArea';
import Panel from '@/components/Panel';
import RowPager from '@/components/RowPager';
import SampleButton from '@/components/SampleButton';
import SearchBox from '@/components/SearchBox';
import SourceBox, { SourceSummary } from '@/components/SourceBox';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { clearCustomDialectCache, getCustomDialect, parseQuickFixXml } from '@/lib/dialect';
import { readTextFile } from '@/lib/readTextFile';
import { PLAIN_TEXT } from '@/lib/plainText';

const SAMPLE = `<fix major="4" minor="4">
  <fields>
    <field number="5001" name="DeskCode" type="STRING" />
    <field number="5002" name="AlgoFamily" type="CHAR">
      <value enum="V" description="VWAP" />
      <value enum="T" description="TWAP" />
      <value enum="P" description="PERCENT_OF_VOLUME" />
    </field>
    <field number="5010" name="MaxParticipation" type="PERCENTAGE" />
  </fields>
</fix>`;
const count = (n) => n.toLocaleString('en-US');

export default function CustomDialectPage() {
  const [dialect, setDialect] = useState(null);
  const [mode, setMode] = useState('file');
  const [draft, setDraft] = useState('');
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [help, setHelp] = useState(false);

  useEffect(() => { setDialect(getCustomDialect() || null); }, []);

  const load = (xml) => {
    setError('');
    let parsed = null;
    try { parsed = parseQuickFixXml(xml); } catch (e) { setError(`This is not a QuickFIX dictionary: ${e.message}`); return; }
    if (!parsed?.fields?.length) { setError('No <field> entries found. FIXify reads QuickFIX XML dictionaries.'); return; }
    localStorage.setItem('fixify-custom-dialect', JSON.stringify(parsed));
    clearCustomDialectCache();
    setDialect(parsed);
    setDraft('');
    setQuery('');
    setChanging(false);
  };
  const remove = () => {
    localStorage.removeItem('fixify-custom-dialect');
    clearCustomDialectCache();
    setDialect(null);
    setChanging(false);
  };

  const fields = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (dialect?.fields || []).filter((f) => !q || [f.tag, f.name, f.type, ...(f.values || []).map((v) => v.description)].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [dialect, query]);

  return (
    <Workspace
      id="dialect" icon={BookOpen} title="Custom FIX Dictionary" description="Load a counterparty's QuickFIX dictionary, and its own tags get names in every tool." onInfo={() => setHelp(true)}
      actions={dialect && <button type="button" title="Remove this dictionary" aria-label="Remove this dictionary" onClick={remove} className="fx-icon-btn"><Trash2 aria-hidden="true" /></button>}
      left={<>
        {dialect && !changing ? <SourceSummary label="Dictionary" name={dialect.version || 'Custom dictionary'} detail={`${count(dialect.fields?.length || 0)} fields`} onChange={() => setChanging(true)} /> : (
          <SourceBox label="Dictionary" mode={mode} onMode={setMode} actions={<><SampleButton onClick={() => load(SAMPLE)} />{dialect && <button type="button" onClick={() => { setChanging(false); setError(''); }} className="fx-btn-secondary">Cancel</button>}</>}>
            {mode === 'file' ? <DropArea label="Dictionary file" title="Drop a dictionary here, or click to choose one" hint="QuickFIX XML (.xml)" extensions={['.xml']} onFiles={async ([file]) => load(await readTextFile(file))} /> : (
              <div className="space-y-2"><textarea {...PLAIN_TEXT} aria-label="Dictionary XML" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Paste QuickFIX XML here…" className="fx-input h-48 w-full resize-y font-mono" /><button type="button" onClick={() => load(draft)} disabled={!draft.trim()} className="fx-btn-primary w-full">Use this dictionary</button></div>
            )}
            {error && <p role="alert" className="mt-2 break-words text-sm text-bad">{error}</p>}
          </SourceBox>
        )}
        {dialect && (
          <PaneSection collapsible title="Where it is used">
            <p className="text-sm text-[var(--text-muted)]">In every tool that names tags, in this browser only, until you remove it.</p>
            <Link href="/fixtags" className="fx-btn-secondary w-full"><Library className="h-4 w-4" aria-hidden="true" /> Open the FIX Dictionary</Link>
          </PaneSection>
        )}
      </>}
      leftTitle="Dictionary"
    >
      {!dialect ? <EmptyState start icon={BookOpen} title="No dictionary loaded" onExample={() => load(SAMPLE)}>Firms often use tags from 5000 up for their own fields. Load their dictionary to see names instead of numbers.</EmptyState> : (
        <Panel flush title={`Fields (${count(fields.length)})`} actions={<SearchBox label="Find a field" placeholder="Tag, name, type or value" value={query} onChange={setQuery} />}>
          <div className="overflow-x-auto"><table className="fx-table">
            <thead><tr><th>Tag</th><th>Name</th><th>Type</th><th>Values</th></tr></thead>
            <tbody>
              {fields.length === 0 && <tr><td colSpan={4} className="!py-6 text-center text-[var(--text-muted)]">No field matches this search.</td></tr>}
              <RowPager items={fields} pageSize={200} colSpan={4}>{(f) => (
                <tr key={f.tag}>
                  <td className="font-semibold tabular-nums">{f.tag}</td><td className="font-medium">{f.name}</td><td className="text-[var(--text-muted)]">{f.type}</td>
                  <td className="text-[var(--text-muted)]">{(f.values || []).map((v) => `${v.enum} = ${v.description}`).join(', ')}</td>
                </tr>
              )}</RowPager>
            </tbody>
          </table></div>
        </Panel>
      )}
      {help && (
        <Dialog title="How custom dictionaries work" icon={BookOpen} onClose={() => setHelp(false)}>
          <div className="space-y-3 text-sm text-[var(--text-muted)]">
            <p>Load a QuickFIX XML dictionary as a file or as text. Its fields and their allowed values are added to the standard ones.</p>
            <p>It works in every tool straight away. Loading another dictionary replaces it, and the bin at the top removes it.</p>
          </div>
        </Dialog>
      )}
    </Workspace>
  );
}
