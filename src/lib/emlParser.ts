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
  const decoder = new TextDecoder(charset);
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
  return html.replace(/<!--[\s\S]*?-->/g,"").replace(/<(style|script|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,"")
    .replace(/<\/?(?:div|p|br|li|tr|h[1-6])\b[^>]*>/gi,"\n").replace(/<[^>]+>/g,"")
    .replace(/&(#x[a-f0-9]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
      if (!code.startsWith("#")) return entities[code.toLowerCase()] ?? entity;
      const n = /^#x/i.test(code) ? parseInt(code.slice(2),16) : Number(code.slice(1));
      return n <= 0x10ffff ? String.fromCodePoint(n) : entity;
    });
}

function extract(part: ReturnType<typeof splitPart>, depth: number): { plain: boolean; text: string } | undefined {
  const { headers, body } = part;
  const type = headers["content-type"] || "text/plain";
  if (depth > 10 || /attachment|filename\s*=/i.test(headers["content-disposition"] ?? "") || /;\s*name=/i.test(type)) return;
  if (/^multipart\//i.test(type)) {
    const bound = type.match(/boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);
    if (!bound) return;
    const sections = ("\n"+body).split("\n--"+(bound[1] ?? bound[2])).slice(1);
    let fallback;
    for (const section of sections) {
      if (section.startsWith("--")) break;
      if (!section.includes("\n\n")) continue;
      const found = extract(splitPart(section.trimStart()),depth+1);
      if (found?.plain && found.text.trim()) return found;
      if (found && !fallback) fallback = found;
    }
    return fallback;
  }
  if (!/^text\/(?:html|plain)\b/i.test(type)) return;
  const plain = /^text\/plain/i.test(type);
  const decoded = decode(body,headers["content-transfer-encoding"] ?? "", type.match(/charset=["']?([^"';\s]+)/i)?.[1]);
  return { plain, text: plain ? decoded : stripHTML(decoded) };
}

export function parseEml(input: string) {
  const part = splitPart(input.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n"));
  const { headers } = part;
  const body = extract(part,0)?.text.replace(/\r\n?/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
  if (!body) throw new Error("No readable message body. Try pasting the email text.");
  const subject = decodeHeader(headers.subject);
  return { subject, from: decodeHeader(headers.from), date: headers.date ?? "", body,
    text: (subject ? "Subject: " + subject + "\n\n" : "") + body };
}
