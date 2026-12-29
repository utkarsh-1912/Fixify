import { FileInput } from 'lucide-react';

/** Takes the log that is already loaded in Logs Processor. Only an icon; the tooltip says what it does. */
export default function LoadedLogButton({ lines, onClick, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="fx-icon-btn" title={`Use the log loaded in Logs Processor (${lines.toLocaleString('en-US')} lines)`} aria-label="Use loaded log">
      <FileInput aria-hidden="true" />
    </button>
  );
}
