import { FlaskConical } from 'lucide-react';

/** Fills a tool with example data. Beside the File and Paste switch it has its name; in a title bar only its icon shows. */
export default function SampleButton({ onClick, disabled, what = 'sample' }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="fx-btn-secondary fx-btn-sm" title="Try it with sample data" aria-label={`Load ${what}`}>
      <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" /> Sample
    </button>
  );
}
