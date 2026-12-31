type Headers = Record<string, string>;
function splitPart(value: string) {
  const boundary = value.indexOf("\n\n");
  if (boundary < 0) throw new Error("Missing email headers.");
  const headers: Headers = Object.create(null);
  const unfolded = value.slice(0,boundary).replace(/\n[ \t]+/g, " ");
  for (const line of unfolded.split("\n")) {
    const colon = line.indexOf(":");
    if (colon > 0) headers[line.slice(0,colon).trim().toLowerCase()] = line.slice(colon+1).trim();
  }
  return { headers, body: value.slice(boundary+2) };
}

function decode(input: string, encoding: string, charset = "utf-8") {
  let decoder: TextDecoder;
  try { decoder = new TextDecoder(charset); } catch { decoder = new TextDecoder(); }
  if (/^(?:b|base64)$/i.test(encoding)) {
    return decoder.decode(Uint8Array.from(atob(input.replace(/\s+/g,"")), c => c.charCodeAt(0)));
  }
  if (!/^(?:q|quoted-printable)$/i.test(encoding)) return input;
  return input.replace(/=\n/g,"").replace(/(?:=[a-fA-F0-9]{2})+/g, group =>
    decoder.decode(Uint8Array.from(group.slice(1).split("="), h => parseInt(h,16))));
}

function decodeHeader(text = "") {
  return text.replace(/\?=\s+(?==\?)/g,"?=").replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi,
    (_,charset,encoding,content) => decode(/q/i.test(encoding) ? content.replaceAll("_"," ") : content,encoding,charset));
}

function stripHTML(html: string) {
  const entities: Record<string,string> = { amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",rsquo:"’",ndash:"–",mdash:"—" };
  const parts: string[] = [];
  let cursor = 0;
  while (cursor < html.length) {
    const start = html.indexOf("<", cursor);
    if (start < 0) { parts.push(html.slice(cursor)); break; }
    parts.push(html.slice(cursor, start));
    if (html.startsWith("<!--", start)) {
      if (html.indexOf(">", start + 4) < 0) break;
      const end = html.indexOf("-->", start + 4);
      if (end < 0) break;
      cursor = end + 3;
      continue;
    }
    const tag = html.slice(start, start + 12);
    if (!/^<[a-z!/?]/i.test(tag)) { parts.push("<"); cursor = start + 1; continue; }
    const end = html.indexOf(">",start + 1);
    if (end < 0) break;
    cursor = end + 1;
    const hidden = /^<(style|script|head)\b/i.exec(tag);
    if (hidden) {
      if (html.indexOf("/",cursor) < 0) break;
      const close = new RegExp("</" + hidden[1] + "\\s*>", "gi");
      close.lastIndex = cursor;
      if (!close.exec(html)) break;
      cursor = close.lastIndex;
    } else if (/^<\/?(?:div|p|br|li|tr|h[1-6])\b/i.test(tag)) parts.push("\n");
  }
  return parts.join("").replace(/&(#x[a-f0-9]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
      if (!code.startsWith("#")) return entities[code.toLowerCase()] ?? entity;
      const n = /^#x/i.test(code) ? parseInt(code.slice(2),16) : Number(code.slice(1));
      return n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : entity;
    });
}

function extract(part: ReturnType<typeof splitPart>, depth: number): { plain: boolean; text: string } | undefined {
  const { headers, body } = part;
  const type = headers["content-type"] || "text/plain";
  if (depth > 10 || /attachment|filename\s*=/i.test(headers["content-disposition"] ?? "") || /;\s*name=/i.test(type)) return;
  if (/^multipart\//i.test(type)) {
    const bound = type.match(/boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);
    if (!bound) return;
    const delimiter = "--" + (bound[1] ?? bound[2]);
    const alternative = /^multipart\/alternative\b/i.test(type);
    const parts: { plain: boolean; text: string }[] = [];
    let start = -1;
    for (const line of body.matchAll(/^--[^\n]*/gm)) {
      const value = line[0].trimEnd();
      if (value !== delimiter && value !== delimiter + "--") continue;
      if (start >= 0) {
        const section = body.slice(start, line.index);
        if (section.includes("\n\n")) {
          const found = extract(splitPart(section),depth+1);
          if (found?.text.trim()) {
            if (alternative && found.plain) return found;
            parts.push({ ...found, text: found.text.trim() });
          }
        }
      }
      if (value.endsWith("--") && value !== delimiter) break;
      start = line.index + line[0].length + 1;
    }
    if (alternative) return parts[0];
    return { plain: parts.every(p => p.plain), text: parts.map(p => p.text).join("\n\n") };
  }
  if (!/^text\/(?:html|plain)\b/i.test(type)) return;
  const plain = /^text\/plain/i.test(type);
  const decoded = decode(body,headers["content-transfer-encoding"] ?? "", type.match(/charset=["']?([^"';\s]+)/i)?.[1]);
  return { plain, text: plain ? decoded : stripHTML(decoded) };
}

export function parseEml(input: string) {
  const raw = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const part = splitPart(raw.includes("\r") ? raw.replace(/\r\n?/g,"\n") : raw);
  const { headers } = part;
  const body = extract(part,0)?.text.replace(/\r\n?/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
  if (!body) throw new Error("No readable message body. Try pasting the email text.");
  const subject = decodeHeader(headers.subject);
  return { subject, from: decodeHeader(headers.from), date: headers.date ?? "", body,
    text: (subject ? "Subject: " + subject + "\n\n" : "") + body };
}
