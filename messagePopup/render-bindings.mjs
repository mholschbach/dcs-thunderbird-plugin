// render-bindings.mjs
// Renders the result of parseBindingDataHeader() into a container.
// Only textContent / append() is used (no innerHTML),
// because the content comes from an email and is untrusted.

const el = (tag, cls, ...kids) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
};

const dl = (rows) => {
  const d = el('dl', 'bd-dl');
  for (const [k, v] of rows) {
    if (v !== null && v !== undefined && v !== '') d.append(el('dt', '', k), el('dd', '', v));
  }
  return d;
};

function renderLabel(m) {
  const rows = [
    ['Policy', m.policyIdentifier],
    ['Classification', m.classification],
    ...m.categories.map((c) => [`${c.tagName} (${c.type})`, c.values.join(', ')]),
    ['Originator', m.originatorId && `${m.originatorId.value} (${m.originatorId.type})`],
    ['Created', m.creationDateTime],
    ['Review date', m.reviewDateTime],
  ];
  return el('div', 'bd-label', el('h4', '', 'Confidentiality label'), dl(rows));
}

function renderElements(items) {
  const rows = items.map((m) => {
    const attrs = Object.values(m.attributes).join(', ');
    return [m.name, attrs ? `${m.value} (${attrs})` : m.value];
  });
  return dl(rows);
}

function renderBinding(b, index) {
  const section = el('section', 'bd-binding', el('h3', '', `Binding ${index + 1}${b.id ? ` – ${b.id}` : ''}`));

  const plain = b.metadata.filter((m) => m.kind === 'element');
  if (plain.length) section.append(renderElements(plain));

  for (const m of b.metadata.filter((x) => x.kind === 'confidentialityLabel')) {
    section.append(renderLabel(m));
  }

  if (b.dataReference) {
    section.append(
      dl([
        ['Data reference', b.dataReference.uri === '' ? '(entire message)' : b.dataReference.uri],
        ['Content-Type', b.dataReference.contentType],
      ]),
    );
  }
  return section;
}

const CSS = `
.bd-root { font: 13px system-ui, sans-serif; }
.bd-binding { border: 1px solid #8884; border-radius: 6px; padding: 8px 12px; margin: 8px 0; }
.bd-binding h3 { margin: 0 0 6px; font-size: 14px; }
.bd-label { margin-top: 8px; padding-top: 6px; border-top: 1px dashed #8886; }
.bd-label h4 { margin: 0 0 4px; font-size: 13px; }
.bd-dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 4px 0; }
.bd-dl dt { font-weight: 600; }
.bd-dl dd { margin: 0; overflow-wrap: anywhere; }
`;

export function renderBindings(result, container) {
  if (!document.getElementById('bd-styles')) {
    const style = el('style', '', CSS);
    style.id = 'bd-styles';
    document.head.append(style);
  }

  const root = el(
    'div',
    'bd-root',
    dl([
      ['Binding type', result.bindingType],
      [
        'Signature reference',
        result.signatureReference &&
          `${result.signatureReference.uri} (${result.signatureReference.contentType ?? '–'})`,
      ],
    ]),
    ...result.bindings.map(renderBinding),
  );
  container.replaceChildren(root);
}