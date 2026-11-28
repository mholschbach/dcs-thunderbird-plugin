// binding-data.mjs
// Parses the "Binding-Data" header of an email (STANAG 4778 Binding Information):
//   1. Extract the header from the raw .eml and unfold it
//   2. Reassemble RFC 2231 parameter continuations (name*0, name*1, ...)
//   3. Base64-decode binding-data-object -> XML
//   4. Convert the XML (BindingInformation) into a JS object
//
// Runs in the browser (DOMParser) and in Node >= 18.
// In Node, the XML is parsed with @xmldom/xmldom:  npm i @xmldom/xmldom

const NS = {
  s4778: 'urn:nato:stanag:4778:bindinginformation:1:0',
  s4774: 'urn:nato:stanag:4774:confidentialitymetadatalabel:1:0',
  s4778pca: 'urn:nato:stanag:4778:profile:cryptoartefact:1:0',
  xmime: 'http://www.w3.org/2005/05/xmlmime',
};

/* ---------- 1. Extract the header from a raw EML ---------- */

export function extractBindingDataHeader(rawEml) {
  const end = rawEml.search(/\r?\n\r?\n/);
  const head = (end === -1 ? rawEml : rawEml.slice(0, end))
    .replace(/\r?\n[ \t]+/g, ' '); // unfold header folding (RFC 5322)
  const m = head.match(/^Binding-Data:[ \t]*(.*)$/im);
  return m ? m[1] : null;
}

/* ---------- 2. Parse RFC 2231 parameters ---------- */

export function parseHeaderParams(value) {
  // name[*index][*]="quoted"  or  name[*index][*]=token
  const re = /([A-Za-z0-9!#$%&'+.^_`|~-]+?)(?:\*(\d+))?(\*)?\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s;]+))/g;
  const collected = {}; // name -> [{ idx, encoded, value }]
  let m;
  while ((m = re.exec(value)) !== null) {
    const [, name, idx, star, quoted, token] = m;
    const raw = quoted !== undefined ? quoted.replace(/\\(.)/g, '$1') : token;
    (collected[name.toLowerCase()] ??= []).push({
      idx: idx === undefined ? 0 : Number(idx),
      encoded: Boolean(star),
      value: raw,
    });
  }

  const params = {};
  for (const [name, parts] of Object.entries(collected)) {
    parts.sort((a, b) => a.idx - b.idx);
    let anyEncoded = false;
    let joined = '';
    for (const p of parts) {
      if (p.encoded) {
        anyEncoded = true;
        // charset'lang' only appears in the first segment
        joined += p.idx === 0 ? p.value.replace(/^[^']*'[^']*'/, '') : p.value;
      } else {
        joined += p.value.replace(/%/g, '%25');
      }
    }
    params[name] = anyEncoded ? decodeURIComponent(joined) : joined; // charset assumed to be UTF-8
  }
  return params;
}

/* ---------- 3. Base64 -> UTF-8 ---------- */

export function base64ToUtf8(b64) {
  const clean = b64.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') return Buffer.from(clean, 'base64').toString('utf8');
  const bin = atob(clean);
  return new TextDecoder('utf-8').decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/* ---------- 4. XML -> object ---------- */

async function parseXml(xml) {
  let Parser = globalThis.DOMParser;
  if (!Parser) ({ DOMParser: Parser } = await import('@xmldom/xmldom'));
  const doc = new Parser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    throw new Error('Binding-Data XML is not well-formed');
  }
  return doc;
}

const children = (el, ns, name) =>
  Array.from(el?.childNodes ?? []).filter(
    (n) => n.nodeType === 1 && (!ns || n.namespaceURI === ns) && (!name || n.localName === name),
  );
const text = (el) => (el ? el.textContent.trim() : null);

function parseConfidentialityLabel(label) {
  const info = children(label, NS.s4774, 'ConfidentialityInformation')[0];
  const originator = children(label, NS.s4774, 'OriginatorID')[0];
  return {
    reviewDateTime: label.getAttribute('ReviewDateTime') || null,
    policyIdentifier: text(children(info, NS.s4774, 'PolicyIdentifier')[0]),
    classification: text(children(info, NS.s4774, 'Classification')[0]),
    categories: children(info, NS.s4774, 'Category').map((c) => ({
      type: c.getAttribute('Type'),
      tagName: c.getAttribute('TagName'),
      values: children(c, NS.s4774, 'GenericValue').map(text),
    })),
    originatorId: originator
      ? { type: originator.getAttribute('IDType'), value: text(originator) }
      : null,
    creationDateTime: text(children(label, NS.s4774, 'CreationDateTime')[0]),
  };
}

function parseMetadata(el) {
  const child = children(el)[0];
  if (!child) return null;
  if (child.namespaceURI === NS.s4774 && child.localName === 'originatorConfidentialityLabel') {
    return { kind: 'confidentialityLabel', ...parseConfidentialityLabel(child) };
  }
  // generic element, e.g. s5636:Title, s5636:Creator, ...
  const attributes = {};
  for (const a of Array.from(child.attributes)) attributes[a.name] = a.value;
  return {
    kind: 'element',
    name: child.localName,
    namespace: child.namespaceURI,
    value: text(child),
    attributes,
  };
}

function parseBinding(el) {
  const ref = children(el, NS.s4778, 'DataReference')[0];
  return {
    id: el.getAttribute('Id') || null,
    metadata: children(el, NS.s4778, 'Metadata').map(parseMetadata).filter(Boolean),
    dataReference: ref
      ? {
          uri: ref.getAttribute('URI'),
          contentType: ref.getAttributeNS(NS.xmime, 'contentType') || null,
        }
      : null,
  };
}

export async function parseBindingInformation(xml) {
  const doc = await parseXml(xml);
  const root = doc.documentElement;
  const sig = Array.from(root.getElementsByTagNameNS(NS.s4778pca, 'SignatureReference'))[0];
  return {
    // all MetadataBinding elements, including those nested in BindingInformationContainer
    bindings: Array.from(root.getElementsByTagNameNS(NS.s4778, 'MetadataBinding')).map(parseBinding),
    signatureReference: sig
      ? { uri: sig.getAttribute('URI'), contentType: sig.getAttributeNS(NS.xmime, 'contentType') || null }
      : null,
  };
}

/* ---------- Full pipeline ---------- */

// For when you already have the header value (e.g. Thunderbird messages.getFull)
export async function parseBindingDataHeader(headerValue) {
  const params = parseHeaderParams(headerValue);
  if (!params['binding-data-object']) throw new Error('binding-data-object is missing');
  const xml = base64ToUtf8(params['binding-data-object']);
  return {
    bindingType: params['binding-type'] ?? null,
    xml,
    ...(await parseBindingInformation(xml)),
  };
}

// For a complete raw .eml
export async function parseBindingData(rawEml) {
  const header = extractBindingDataHeader(rawEml);
  if (header === null) throw new Error('No Binding-Data header found');
  return parseBindingDataHeader(header);
}

/* ---------- CLI: node binding-data.mjs file.eml ---------- */

if (typeof process !== 'undefined' && process.argv[1]?.endsWith('binding-data.mjs') && process.argv[2]) {
  const { readFile } = await import('node:fs/promises');
  const result = await parseBindingData(await readFile(process.argv[2], 'latin1'));
  console.log(JSON.stringify(result, (k, v) => (k === 'xml' ? undefined : v), 2));
}