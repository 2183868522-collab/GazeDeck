const byId = id => document.getElementById(id);

export function wireWorkbenchDialogs() {
  for (const dialog of document.querySelectorAll('dialog.wb-dialog')) {
    dialog.setAttribute('closedby', 'any');
    if ('closedBy' in dialog) continue;

    // Older desktop browsers retarget backdrop pointer events to the dialog itself.
    // Padding inside the dialog and a drag starting inside are both intentional interactions.
    let pressedOutside = null;
    const onBackdrop = event => {
      if (event.target !== dialog) return false;
      const box = dialog.getBoundingClientRect();
      return event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom;
    };
    dialog.addEventListener('pointerdown', event => {
      pressedOutside = event.isPrimary && event.button === 0 && onBackdrop(event) ? event.pointerId : null;
    });
    dialog.addEventListener('pointercancel', () => { pressedOutside = null; });
    dialog.addEventListener('close', () => { pressedOutside = null; });
    dialog.addEventListener('click', event => {
      const dismiss = pressedOutside !== null && (event.pointerId == null || pressedOutside === event.pointerId) && onBackdrop(event);
      pressedOutside = null;
      if (!dismiss) return;
      event.preventDefault();
      event.stopPropagation();
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
    });
  }

  document.addEventListener('click', event => {
    if (!document.body.classList.contains('bench-view')) return;
    for (const menu of document.querySelectorAll('details.wb-device[open]')) {
      if (!event.composedPath().includes(menu)) menu.open = false;
    }
  });
  byId('wbActionCancel').onclick = () => byId('wbActionDialog').close();
}

// Only an explicit form submission returns an answer. Escape, the backdrop and
// Cancel all leave the caller's model untouched.
export async function askWorkbench({ title, message, action, initialValue, notice = false, destructive = false }) {
  const dialog = byId('wbActionDialog');
  if (dialog.open) return null;
  const input = byId('wbActionInput'), accept = byId('wbActionAccept'), cancel = byId('wbActionCancel');
  const editing = initialValue !== undefined;
  byId('wbActionTitle').textContent = title;
  byId('wbActionMessage').textContent = message;
  byId('wbActionField').hidden = !editing;
  input.value = initialValue ?? '';
  cancel.hidden = notice;
  accept.textContent = action;
  accept.className = destructive ? 'danger' : 'primary';
  dialog.returnValue = '';
  const closed = new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
  dialog.showModal();
  if (editing) { input.focus(); input.select(); }
  else (notice ? accept : cancel).focus();
  await closed;
  if (dialog.returnValue !== 'accept') return null;
  return editing ? input.value : true;
}
