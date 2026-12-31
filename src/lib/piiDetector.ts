const email = /(?<![\p{L}\p{N}\p{M}_.+-])[\p{L}\p{N}\p{M}_.+-]+@[\p{L}\p{N}\p{M}.-]+\.[\p{L}\p{M}]{2,}/gu;
const phone = /(?<![\d/])(?:\b\d{10}\b|\+\d{7,15}(?![ .\u00a0-]\d)|(?:\+?\d{1,3}[ .\u00a0-])?(?:\(?\d{3,5}\)?[ .\u00a0-])?\d{3,5}[ .\u00a0-]\d{4,5})(?![\d/])/g;

function redactPhones(text: string, mask: (value: string) => string = () => "[PHONE_REDACTED]") {
  return text.replace(phone, (match, index: number) => {
    const prefix = text.slice(0, index);
    if (/(?:[₹$€£#]|\b(?:rs\.?|inr|usd|eur|budget|cost|price|order|id|invoice))\s*(?:is\s*)?[:#-]?\s*$/i.test(prefix)) return match;
    if (/^\d{10}$/.test(match) && !/^[6-9]/.test(match) &&
      !/\b(?:call|phone|tel|mob|mobile|whatsapp|contact|reach me|number)\s*[:.-]?\s*$/i.test(prefix)) return match;
    return mask(match);
  });
}

export function detectPII(text: string) {
  return { hasEmail: !!text.match(email), hasPhone: redactPhones(text) !== text };
}

export function redactPII(text: string) {
  return redactPhones(text.replace(email, "[EMAIL_REDACTED]"));
}

export type MaskSession = { tokens: Map<string,string>; remember: (map: Map<string,string>) => void };

export function maskPII(text: string, existingMap?: ReadonlyMap<string,string>, reserved = "") {
  const map = new Map(existingMap);
  const known = new Map(Array.from(map, ([id,value]) => [value,id]));
  const token = (name: string) => {
    let index = 0;
    for (const id of map.keys()) if (id.startsWith(name + "_")) index = Math.max(index, Number(id.split("_")[1]));
    return (value: string) => {
      const previous = known.get(value);
      if (previous) return previous;
      let id: string;
      do { id = name + "_" + ++index; } while (text.includes(id) || reserved.includes(id) || map.has(id));
      known.set(value,id);
      map.set(id, value);
      return id;
    };
  };
  const masked = redactPhones(text.replace(email, token("EMAIL")), token("PHONE"));
  return { masked, map };
}

export function restorePII(text: string, map: Map<string, string>) {
  return text.replace(/(?:EMAIL|PHONE)_\d+/g, id => map.get(id) ?? id);
}
