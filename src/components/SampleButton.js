import { FlaskConical } from 'lucide-react';

/** Fills a tool with example data. Only an icon, so it is not mistaken for the button that runs the tool. */
export default function SampleButton({ onClick, disabled, what = 'sample' }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="fx-icon-btn fx-sample" title="Try it with sample data" aria-label={`Load ${what}`}>
      <FlaskConical aria-hidden="true" />
    </button>
  );
}
