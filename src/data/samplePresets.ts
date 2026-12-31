import presets from "../../specs/sample-presets.json";

export type SamplePreset = {
  id: string;
  label: string;
  badge: string;
  description: string;
  text: string;
};

export const samplePresets: readonly SamplePreset[] = presets;
