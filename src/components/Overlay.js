'use client';

import { useLayoutEffect, useRef } from 'react';

/** Closing removes the dialog at once, so a lifeless copy of it fades out in its place. */
function fadeOut(dialog) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || dialog.querySelectorAll('*').length > 1500) return;
  const copy = document.createElement('div');
  copy.className = `${dialog.className} fx-leaving`;
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.append(...[...dialog.childNodes].map((node) => node.cloneNode(true)));
  copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  copy.querySelectorAll('dialog').forEach((el) => el.remove());
  copy.querySelectorAll('input').forEach((el) => { if (el.type === 'radio') el.removeAttribute('name'); });
  document.body.append(copy);
  setTimeout(() => copy.remove(), 140);
}

/**
 * Full-screen layer for popups and drawers, built on the native modal <dialog>: Escape closes it, focus
 * stays inside and returns afterwards, and the page behind is inert. Render it only while open.
 * `className` styles the backdrop and places the children; `dismissable={false}` ignores backdrop clicks.
 * `docked` shows the children in a workspace pane instead, beside the results.
 */
export default function Overlay({ docked = false, ...props }) {
  return docked ? <div className="ws-docked">{props.children}</div> : <Modal {...props} />;
}

function Modal({ onClose, dismissable = true, label, className = '', children }) {
  const ref = useRef(null);

  // A layout effect cleans up while the dialog is still in the page; closing it later would not return focus.
  useLayoutEffect(() => {
    const dialog = ref.current;
    const opened = performance.now();
    dialog.showModal();
    return () => {
      if (performance.now() - opened > 200) fadeOut(dialog);
      dialog.close();
    };
  }, []);

  // Children (file inputs, nested overlays) raise events with the same names, so check the target.
  const own = (e) => e.target === e.currentTarget;
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={`fx-overlay ${className}`}
      onCancel={(e) => {
        if (!own(e)) return;
        e.preventDefault(); // closing is the owner's decision; it unmounts this component
        onClose();
      }}
      onClose={(e) => own(e) && !e.currentTarget.open && onClose()} // browsers may force-close on a second Escape
      onClick={(e) => dismissable && own(e) && onClose()}
    >
      {children}
    </dialog>
  );
}
