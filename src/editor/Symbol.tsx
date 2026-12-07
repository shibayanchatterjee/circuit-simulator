import type { PartType } from '../model/types';

/**
 * Schematic symbol drawn in local grid units around the origin.
 * Strokes use currentColor so selection and hover colours come from CSS.
 */
export function SymbolShape({ type }: { type: PartType }) {
  switch (type) {
    case 'resistor':
      return (
        <>
          <path d="M-2 0H-1L-0.833 -0.35L-0.5 0.35L-0.167 -0.35L0.167 0.35L0.5 -0.35L0.833 0.35L1 0H2" />
        </>
      );
    case 'capacitor':
      return (
        <>
          <path d="M-2 0H-0.2M0.2 0H2" />
          <path d="M-0.2 -0.7V0.7M0.2 -0.7V0.7" className="thick" />
        </>
      );
    case 'inductor':
      return (
        <path d="M-2 0H-1.2a0.3 0.3 0 0 1 0.6 0a0.3 0.3 0 0 1 0.6 0a0.3 0.3 0 0 1 0.6 0a0.3 0.3 0 0 1 0.6 0H2" />
      );
    case 'vsource':
      return (
        <>
          <path d="M0 -2V-1M0 1V2" />
          <circle cx="0" cy="0" r="1" />
          <path d="M-0.25 -0.45H0.25M0 -0.7V-0.2M-0.25 0.5H0.25" />
        </>
      );
    case 'isource':
      return (
        <>
          <path d="M0 -2V-1M0 1V2" />
          <circle cx="0" cy="0" r="1" />
          <path d="M0 -0.6V0.45" />
          <polygon points="0,0.65 -0.22,0.25 0.22,0.25" className="filled" />
        </>
      );
    case 'diode':
      return (
        <>
          <path d="M-2 0H-0.5M0.5 0H2" />
          <polygon points="-0.5,-0.6 -0.5,0.6 0.5,0" />
          <path d="M0.5 -0.6V0.6" className="thick" />
        </>
      );
    case 'npn':
      return (
        <>
          <circle cx="0.2" cy="0" r="1.3" />
          <path d="M-2 0H-0.4" />
          <path d="M-0.4 -0.7V0.7" className="thick" />
          <path d="M-0.4 -0.3L1 -1V-2M-0.4 0.3L1 1V2" />
          <polygon points="0.72,0.86 0.318,0.883 0.496,0.525" className="filled" />
        </>
      );
    case 'pnp':
      return (
        <>
          <circle cx="0.2" cy="0" r="1.3" />
          <path d="M-2 0H-0.4" />
          <path d="M-0.4 -0.7V0.7" className="thick" />
          <path d="M-0.4 -0.3L1 -1V-2M-0.4 0.3L1 1V2" />
          <polygon points="0.02,-0.51 0.422,-0.487 0.244,-0.845" className="filled" />
        </>
      );
    case 'nmos':
      return (
        <>
          <path d="M-2 0H-0.6" />
          <path d="M-0.6 -0.8V0.8M-0.3 -0.8V-0.35M-0.3 -0.2V0.2M-0.3 0.35V0.8" className="thick" />
          <path d="M-0.3 -0.6H1V-2M-0.3 0.6H1V2M-0.3 0H1V0.6" />
          <polygon points="-0.25,0 0.15,-0.2 0.15,0.2" className="filled" />
        </>
      );
    case 'pmos':
      return (
        <>
          <path d="M-2 0H-0.95" />
          <circle cx="-0.8" cy="0" r="0.15" />
          <path d="M-0.6 -0.8V0.8M-0.3 -0.8V-0.35M-0.3 -0.2V0.2M-0.3 0.35V0.8" className="thick" />
          <path d="M-0.3 -0.6H1V-2M-0.3 0.6H1V2M-0.3 0H1V-0.6" />
          <polygon points="0.25,0 -0.15,-0.2 -0.15,0.2" className="filled" />
        </>
      );
    case 'ground':
      return <path d="M0 0V0.5M-0.6 0.5H0.6M-0.4 0.75H0.4M-0.2 1H0.2" />;
    case 'netlabel':
      return <path d="M0 0H0.4L0.8 -0.4H2.4V0.4H0.8L0.4 0" />;
  }
}

/** Small symbol for the parts palette, fitted to a 48x48 box. */
export function PaletteIcon({ type }: { type: PartType }) {
  return (
    <svg viewBox="-2.4 -2.4 4.8 4.8" width="40" height="40" className="palette-icon">
      <g className="symbol">
        <SymbolShape type={type} />
      </g>
    </svg>
  );
}
