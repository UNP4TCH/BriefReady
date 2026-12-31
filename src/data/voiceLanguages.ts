export const languages = ["auto","english","hindi","bengali","tamil","marathi","telugu","spanish","french"] as const;
export type Language = typeof languages[number];
