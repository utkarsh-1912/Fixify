import { FlaskConical } from 'lucide-react';

/** Fills a tool with example data. An icon, so the box's main action stays in front. */
export default function SampleButton({ onClick, disabled, what = 'sample' }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="fx-icon-btn" title="Try it with sample data" aria-label={`Load ${what}`}>
      <FlaskConical aria-hidden="true" />
    </button>
  );
}
