const email = /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi;
// Plain digit strings are ambiguous IDs. Require a phone separator or an international "+".
const phone = /(?<![\d/])(?:\+\d{7,15}(?![ .\u00a0-]\d)|(?:\+?\d{1,3}[ .\u00a0-])?(?:\(?\d{3,5}\)?[ .\u00a0-])?\d{3,5}[ .\u00a0-]\d{4,5})(?![\d/])/g;

function redactPhones(text: string, mask: (value: string) => string = () => "[PHONE_REDACTED]") {
  return text.replace(phone, (match, index: number) => {
    const prefix = text.slice(0, index);
    return /(?:₹|\$|€|£|\b(?:rs\.?|inr|usd|eur|order|id|invoice))\s*[:#]?\s*$/i.test(prefix)
      ? match : mask(match);
  });
}

export function detectPII(text: string) {
  return { hasEmail: !!text.match(email), hasPhone: redactPhones(text) !== text };
}

export function redactPII(text: string) {
  return redactPhones(text.replace(email, "[EMAIL_REDACTED]"));
}

export function maskPII(text: string) {
  const map = new Map<string, string>();
  const token = (name: string) => {
    let index = 0;
    return (value: string) => {
      let id: string;
      do { id = name + "_" + ++index; } while (text.includes(id));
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
