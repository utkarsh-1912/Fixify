'use client';

import { useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { UploadCloud } from 'lucide-react';

/**
 * The one place files are dropped or chosen. `onFiles(files)` may be async; an error it throws is shown here.
 * `extensions` limits the file types, e.g. ['.txt', '.log'].
 */
export default function DropArea({ onFiles, extensions, multiple = false, disabled = false, title, hint, label, className = 'min-h-64' }) {
  const [error, setError] = useState('');
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    multiple,
    disabled,
    accept: extensions && { 'text/plain': extensions },
    onDrop: async (files, rejected) => {
      setError(rejected.length ? `"${rejected[0].file.name}" is not supported. ${rejected[0].errors[0]?.code === 'too-many-files' ? 'Choose one file at a time.' : `Use ${extensions?.join(', ')}.`}` : '');
      if (!files.length) return;
      try {
        await onFiles(files);
      } catch (e) {
        setError(e.message);
      }
    },
  });

  return (
    <div className="fx-drop space-y-2">
      <div
        {...getRootProps()}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-3 text-center ${className} ${isDragActive ? 'border-[var(--primary)] bg-[var(--primary-faint)]' : 'border-[var(--border)] bg-[var(--background)] hover:border-[var(--text-muted)]'}`}
      >
        <input {...getInputProps()} aria-label={label} />
        <UploadCloud className="h-9 w-9 text-[var(--text-muted)]" aria-hidden="true" />
        <p className="text-sm font-semibold">{title}</p>
        {hint && <p className="max-w-xl text-xs text-[var(--text-muted)]">{hint}</p>}
      </div>
      {error && <p role="alert" className="text-xs text-bad">{error}</p>}
    </div>
  );
}
