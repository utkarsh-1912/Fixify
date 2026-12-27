/**
 * Puts text on the clipboard; resolves to whether it worked. The clipboard API is missing on plain http
 * and may be refused, so a selected text field and the browser's own copy command is the second try.
 */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  const field = document.createElement('textarea');
  const focused = document.activeElement;
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {}
  field.remove();
  focused?.focus?.();
  if (!copied) window.alert('The browser did not allow copying. Select the text and press Ctrl+C.');
  return copied;
}
