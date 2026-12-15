// Client-side anti-copy & deterrent layer (keeps normal editing inside inputs/textareas).
const editable = el => el && el.nodeType === 1 && (el.closest('input,textarea,select,[contenteditable="true"]') || el.isContentEditable);

document.addEventListener('contextmenu', e => {
  if (!editable(e.target)) e.preventDefault();
});

document.addEventListener('selectstart', e => {
  if (!editable(e.target)) e.preventDefault();
});

document.addEventListener('copy', e => {
  if (!editable(e.target)) e.preventDefault();
});

document.addEventListener('cut', e => {
  if (!editable(e.target)) e.preventDefault();
});

document.addEventListener('dragstart', e => {
  if (!editable(e.target)) e.preventDefault();
});

document.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'F12') { e.preventDefault(); return; }
  if (mod && e.shiftKey && ['i', 'j', 'c', 'k'].includes(k)) { e.preventDefault(); return; }
  if (mod && ['u', 's', 'p'].includes(k)) { e.preventDefault(); return; }
  if (mod && (k === 'c' || k === 'a') && !editable(document.activeElement)) { e.preventDefault(); return; }
});
