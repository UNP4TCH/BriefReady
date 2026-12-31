import presets from "../../specs/sample-presets.json";

export const samplePresets = presets.map(p => ({ ...p, label: p.title }));
export type SamplePreset = typeof samplePresets[number];
