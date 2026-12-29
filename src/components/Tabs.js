import { useLayoutEffect, useRef } from 'react';

/** The mark of the chosen part slides over from the one before. */
function useSlidingMark(value) {
  const group = useRef(null);
  const last = useRef(null);
  useLayoutEffect(() => {
    const tab = group.current.querySelector('.fx-tab.active');
    if (!tab) { last.current = null; return; }
    const now = { left: tab.offsetLeft, width: tab.offsetWidth };
    const from = last.current;
    last.current = now;
    if (!from?.width || !now.width || (from.left === now.left && from.width === now.width) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    tab.animate(
      [{ transform: `translateX(${from.left - now.left}px) scaleX(${from.width / now.width})`, transformOrigin: 'left' }, { transform: 'none', transformOrigin: 'left' }],
      { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', pseudoElement: '::before' },
    );
  }, [value]);
  return group;
}

/**
 * A switch between a few views: options is [{ id, label, icon }]. With `compact` phones show only the icons, with
 * `iconOnly` every screen does. `line` underlines the chosen part: for the main choice of a page.
 */
export default function Tabs({ label, options, value, onChange, disabled, compact = false, iconOnly = false, line = false }) {
  const group = useSlidingMark(value);
  return (
    <div ref={group} role="group" aria-label={label} className={line ? 'fx-tab-line' : 'fx-tab-group w-fit'}>
      {options.map(({ id, label: text, icon: Icon }) => (
        <button key={id} type="button" title={compact || iconOnly ? text : undefined} aria-pressed={value === id} disabled={disabled} onClick={() => onChange(id)} className={`fx-tab${value === id ? ' active' : ''}`}>
          {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />} {iconOnly ? <span className="sr-only">{text}</span> : compact ? <span className="max-sm:sr-only">{text}</span> : text}
        </button>
      ))}
    </div>
  );
}
