'use client';

import { useLayoutEffect, useRef } from 'react';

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
    dialog.showModal();
    return () => dialog.close();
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
