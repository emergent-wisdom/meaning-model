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
