/** All coordinates are in grid units. One grid unit = one snap step on the canvas. */
export interface Point {
  x: number;
  y: number;
}

/** Quarter turns clockwise. */
export type Rotation = 0 | 1 | 2 | 3;

export type PartType =
  | 'resistor'
  | 'capacitor'
  | 'inductor'
  | 'vsource'
  | 'isource'
  | 'diode'
  | 'npn'
  | 'pnp'
  | 'nmos'
  | 'pmos'
  | 'ground'
  | 'netlabel';

export interface Component {
  id: string;
  type: PartType;
  /** Reference designator, e.g. R1. */
  name: string;
  /** SPICE value or model name, e.g. "10k", "1u", "SIN(0 1 1k)", "2N3904". */
  value: string;
  x: number;
  y: number;
  rotation: Rotation;
}

export interface Wire {
  id: string;
  /** Polyline of orthogonal segments. Always at least two points. */
  points: Point[];
}

export type AnalysisKind = 'op' | 'tran' | 'ac' | 'dc';

/** Simulation settings, saved with the schematic. Values are SPICE numbers as text. */
export interface SimSettings {
  analysis: AnalysisKind;
  tran: { stop: string; step: string };
  ac: { start: string; stop: string; pointsPerDecade: string; sourceId: string };
  dc: { sourceId: string; start: string; stop: string; step: string };
}

export const defaultSimSettings = (): SimSettings => ({
  analysis: 'op',
  tran: { stop: '5m', step: '10u' },
  ac: { start: '10', stop: '1meg', pointsPerDecade: '20', sourceId: '' },
  dc: { sourceId: '', start: '0', stop: '5', step: '0.05' },
});

export interface Schematic {
  version: 1;
  components: Component[];
  wires: Wire[];
  sim?: SimSettings;
}

export const emptySchematic = (): Schematic => ({ version: 1, components: [], wires: [] });
