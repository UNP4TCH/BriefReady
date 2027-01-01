type P = { size?: number; className?: string };

const svgProps = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className,
  "aria-hidden": true,
});

export function BrandLogoIcon({ size = 20 }: P) {
  return (
    <svg {...svgProps(size)}>
      <path d="M10.5 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v6"/>
      <path d="M14 2v5a1 1 0 0 0 1 1h5"/>
      <path d="m14 20 2 2 4-4"/>
    </svg>
  );
}

export function ShieldCheckIcon({ size = 14 }: P) {
  return (
    <svg {...svgProps(size)}>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>
      <path d="m9 12 2 2 4-4"/>
    </svg>
  );
}

export function ShieldAlertIcon({ size = 16 }: P) {
  return (
    <svg {...svgProps(size)}>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>
      <path d="M12 8v4"/>
      <path d="M12 16h.01"/>
    </svg>
  );
}

export function RotateCcwIcon({ size = 14 }: P) {
  return (
    <svg {...svgProps(size)}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
      <path d="M3 3v5h5"/>
    </svg>
  );
}

export function ListChecksIcon({ size = 17 }: P) {
  return (
    <svg {...svgProps(size)}>
      <path d="M13 5h8"/>
      <path d="M13 12h8"/>
      <path d="M13 19h8"/>
      <path d="m3 17 2 2 4-4"/>
      <path d="m3 7 2 2 4-4"/>
    </svg>
  );
}

export function LoaderIcon({ size = 16, className }: P) {
  return (
    <svg {...svgProps(size, className)}>
      <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
    </svg>
  );
}

export function CloseIcon({ size = 17 }: P) {
  return (
    <svg {...svgProps(size)}>
      <path d="M18 6 6 18"/>
      <path d="m6 6 12 12"/>
    </svg>
  );
}
