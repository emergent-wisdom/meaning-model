// Markdown source wrapping is not a prose line break. Preserve explicit hard
// breaks (two spaces or a backslash), including intentional verse lineation.
export function readerInline(text) {
  const escape = (value) => value.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);
  return String(text).replace(/\r\n/g, '\n').split(/( {2,}\n|\\\n|\n)/).map((part) => {
    if (part === '\n') return ' ';
    if (/^(?: {2,}|\\)\n$/.test(part)) return '<br>';
    return escape(part).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>')
      // _word_ emphasis, as Markdown and plain-text editions write italics; never inside a word like snake_case.
      .replace(/(^|[\s(\[“‘"'—-])_([^_\s](?:[^_]*[^_\s])?)_(?=$|[\s.,;:!?)\]”’"'—-])/gu, '$1<em>$2</em>');
  }).join('');
}

// Both the time and space views use the same manuscript and passage anchors.
export function renderReaderBlocks(body, units, { title, targetId } = {}) {
  body.replaceChildren();
  let target = null;
  for (const unit of units) {
    const blocks = String(unit.text ?? '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n\s*/).map((part) => part.trim()).filter(Boolean);
    for (const block of blocks) {
      const heading = block.match(/^(#{1,4})\s+([\s\S]*)$/);
      const element = body.ownerDocument.createElement(heading ? 'h' + heading[1].length : 'p');
      const root = heading?.[1].length === 1 && unit.role === 'document_root';
      element.innerHTML = readerInline(root && title != null ? title : heading ? heading[2] : block);
      element.dataset.nodeId = unit.id;
      body.append(element);
      if (!target && unit.id === targetId) target = element;
    }
  }
  return target;
}

// One opt-in control for the whole manuscript. Follow the stored node id of
// the block the reader picks, including a block inside a multi-paragraph unit.
// No text matching, extra buttons between paragraphs or changes to the story.
export function mountPassageTrace(reader, openRecord) {
  const button = reader?.querySelector('.reader-trace');
  if (!button) return;
  const body = reader.querySelector('[id$="reader-body"]'), header = reader.querySelector('.reader-head');
  const message = reader.querySelector('.trace-message');
  let active = false, focus = null, pending = null;
  function pointTo(block, move = false) {
    focus?.removeAttribute('tabindex');
    focus = block;
    if (block) {
      block.tabIndex = 0;
      if (move) { block.focus({ preventScroll: true }); block.scrollIntoView({ block: 'nearest' }); }
    }
  }
  function stop() {
    pending?.abort(); pending = null;
    active = false; pointTo(null); reader.classList.remove('tracing');
    button.setAttribute('aria-pressed', 'false'); button.textContent = 'Trace passage';
    message.hidden = true;
  }
  button.addEventListener('click', () => {
    if (active) { stop(); return; }
    active = true;
    button.setAttribute('aria-pressed', 'true'); button.textContent = 'Cancel';
    message.hidden = false; message.textContent = 'Choose a passage to see its connections.';
    reader.classList.add('tracing');
    // Keep a single tab stop in even a very long book. Arrow keys move it.
    const top = header.getBoundingClientRect().bottom;
    const blocks = body.children;
    let lo = 0, hi = blocks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (blocks[mid].getBoundingClientRect().bottom <= top) lo = mid + 1; else hi = mid;
    }
    pointTo(blocks[lo] ?? body.firstElementChild);
  });
  async function pick(block) {
    const id = block?.dataset?.nodeId;
    if (!active || pending || !id) return;
    // A compact snapshot may have to fetch its graph. Cancel only this
    // request to navigate, leaving the shared data load available.
    const request = new AbortController();
    pending = request;
    message.textContent = 'Opening connections…';
    try {
      const opened = await openRecord(id, request.signal);
      if (request.signal.aborted) return;
      if (opened) stop();
      else message.textContent = 'This passage has no matching record in this snapshot. Choose another passage.';
    } catch {
      if (!request.signal.aborted) message.textContent = 'The passage record could not be opened. Try again or keep reading.';
    } finally { if (pending === request) pending = null; }
  }
  body.addEventListener('click', (event) => {
    if (active && !event.target.closest('button, a')) pick(event.target.closest('[data-node-id]'));
  });
  reader.addEventListener('keydown', (event) => {
    if (!active) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); stop(); button.focus(); return; }
    if (!focus || event.target !== focus) return;
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); pick(focus); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); event.stopPropagation();
      pointTo((event.key === 'ArrowDown' ? focus.nextElementSibling : focus.previousElementSibling) ?? focus, true);
    }
  });
  reader.querySelector('[id$="reader-close"]').addEventListener('click', stop);
  reader.querySelector('[id$="reader-start"]').addEventListener('click', stop);
  stop(); button.disabled = false; button.hidden = false;
}
