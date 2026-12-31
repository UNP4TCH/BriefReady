const time = String.raw`\d{1,2}:\d{2}(?::\d{2})?(?:[^\S\n]*[ap]m)?`;
const date = String.raw`\d{1,2}[/-]\d{1,2}[/-]\d{2,4}`;
export const whatsappPrefix = new RegExp(
  "^[ \\t]*\\[?(?:" + time + ",[ \\t]*" + date + "|" + date + ",[ \\t]*" + time +
  ")\\]?[ \\t]*(?:[-–][ \\t]*)?[^:\\n]{1,80}:", "im",
);

// Use an opaque separator, not whitespace: phrases must not cross a sender boundary.
export function messageBody(text: string) {
  return text.replace(new RegExp(whatsappPrefix.source, "gim"), prefix => "\0".repeat(prefix.length));
}

export function normalizeInput(input: string) {
  const rawText = input.replace(/\r\n/g, "\n");
  const hasWhatsAppTimestamps = whatsappPrefix.test(rawText);
  return {
    rawText,
    cleanedForMatch: rawText.trim().replace(/\s+/g, " ").toLowerCase(),
    lineCount: rawText ? rawText.split("\n").length : 0,
    charCount: rawText.length,
    hasWhatsAppTimestamps,
    detectedChannels: [
      ...(hasWhatsAppTimestamps ? ["whatsapp"] : []),
      ...(/^((from|subject|to):)/im.test(rawText) ? ["email"] : []),
    ],
  };
}

export type NormalizedInput = ReturnType<typeof normalizeInput>;
