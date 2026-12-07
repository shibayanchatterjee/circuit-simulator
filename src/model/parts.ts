import type { PartType, Point } from './types';

export interface PinDef extends Point {
  name: string;
}

/** What kind of text the value field holds, used for validation. */
export type ValueKind = 'number' | 'source' | 'model' | 'netname' | 'none';

export interface PartDef {
  type: PartType;
  label: string;
  /** SPICE reference designator prefix. Empty for ground. */
  prefix: string;
  defaultValue: string;
  valueKind: ValueKind;
  valueHint: string;
  pins: PinDef[];
  /** Local bounding box used for hit testing and box selection. */
  bbox: { x1: number; y1: number; x2: number; y2: number };
  category: 'Passive' | 'Sources' | 'Semiconductors' | 'Reference';
  /** Text shown in the palette tooltip and the Properties panel. */
  help?: string;
}

const two = (a: string, b: string, horizontal = true): PinDef[] =>
  horizontal
    ? [
        { name: a, x: -2, y: 0 },
        { name: b, x: 2, y: 0 },
      ]
    : [
        { name: a, x: 0, y: -2 },
        { name: b, x: 0, y: 2 },
      ];

export const PARTS: Record<PartType, PartDef> = {
  resistor: {
    type: 'resistor',
    label: 'Resistor',
    prefix: 'R',
    defaultValue: '1k',
    valueKind: 'number',
    valueHint: 'Resistance in ohms, e.g. 470, 4.7k, 1meg',
    pins: two('1', '2'),
    bbox: { x1: -2, y1: -0.6, x2: 2, y2: 0.6 },
    category: 'Passive',
  },
  capacitor: {
    type: 'capacitor',
    label: 'Capacitor',
    prefix: 'C',
    defaultValue: '1u',
    valueKind: 'number',
    valueHint: 'Capacitance in farads, e.g. 100n, 1u, 22p',
    pins: two('1', '2'),
    bbox: { x1: -2, y1: -0.8, x2: 2, y2: 0.8 },
    category: 'Passive',
  },
  inductor: {
    type: 'inductor',
    label: 'Inductor',
    prefix: 'L',
    defaultValue: '1m',
    valueKind: 'number',
    valueHint: 'Inductance in henries, e.g. 10u, 1m',
    pins: two('1', '2'),
    bbox: { x1: -2, y1: -0.6, x2: 2, y2: 0.3 },
    category: 'Passive',
  },
  vsource: {
    type: 'vsource',
    label: 'Voltage source',
    prefix: 'V',
    defaultValue: '5',
    valueKind: 'source',
    valueHint: 'DC volts (5), or a SPICE source such as SIN(0 1 1k), PULSE(0 5 0 1n 1n 1m 2m), AC 1',
    pins: two('+', '-', false),
    bbox: { x1: -1.05, y1: -2, x2: 1.05, y2: 2 },
    category: 'Sources',
  },
  isource: {
    type: 'isource',
    label: 'Current source',
    prefix: 'I',
    defaultValue: '1m',
    valueKind: 'source',
    valueHint: 'DC amps (1m), or a SPICE source such as SIN(0 1m 1k), PULSE(...)',
    pins: two('+', '-', false),
    bbox: { x1: -1.05, y1: -2, x2: 1.05, y2: 2 },
    category: 'Sources',
  },
  diode: {
    type: 'diode',
    label: 'Diode',
    prefix: 'D',
    defaultValue: '1N4148',
    valueKind: 'model',
    valueHint: 'Diode model name, e.g. 1N4148',
    pins: two('A', 'K'),
    bbox: { x1: -2, y1: -0.7, x2: 2, y2: 0.7 },
    category: 'Semiconductors',
  },
  npn: {
    type: 'npn',
    label: 'NPN transistor',
    prefix: 'Q',
    defaultValue: '2N3904',
    valueKind: 'model',
    valueHint: 'BJT model name, e.g. 2N3904',
    pins: [
      { name: 'C', x: 1, y: -2 },
      { name: 'B', x: -2, y: 0 },
      { name: 'E', x: 1, y: 2 },
    ],
    bbox: { x1: -2, y1: -2, x2: 1.6, y2: 2 },
    category: 'Semiconductors',
  },
  pnp: {
    type: 'pnp',
    label: 'PNP transistor',
    prefix: 'Q',
    defaultValue: '2N3906',
    valueKind: 'model',
    valueHint: 'BJT model name, e.g. 2N3906',
    pins: [
      { name: 'C', x: 1, y: 2 },
      { name: 'B', x: -2, y: 0 },
      { name: 'E', x: 1, y: -2 },
    ],
    bbox: { x1: -2, y1: -2, x2: 1.6, y2: 2 },
    category: 'Semiconductors',
  },
  nmos: {
    type: 'nmos',
    label: 'NMOS transistor',
    prefix: 'M',
    defaultValue: 'NMOS',
    valueKind: 'model',
    valueHint: 'MOSFET model, optionally with size: NMOS W=20u L=1u',
    pins: [
      { name: 'D', x: 1, y: -2 },
      { name: 'G', x: -2, y: 0 },
      { name: 'S', x: 1, y: 2 },
    ],
    bbox: { x1: -2, y1: -2, x2: 1.2, y2: 2 },
    category: 'Semiconductors',
  },
  pmos: {
    type: 'pmos',
    label: 'PMOS transistor',
    prefix: 'M',
    defaultValue: 'PMOS',
    valueKind: 'model',
    valueHint: 'MOSFET model, optionally with size: PMOS W=40u L=1u',
    pins: [
      { name: 'D', x: 1, y: 2 },
      { name: 'G', x: -2, y: 0 },
      { name: 'S', x: 1, y: -2 },
    ],
    bbox: { x1: -2, y1: -2, x2: 1.2, y2: 2 },
    category: 'Semiconductors',
  },
  ground: {
    type: 'ground',
    label: 'Ground',
    prefix: '',
    defaultValue: '',
    valueKind: 'none',
    valueHint: '',
    pins: [{ name: 'GND', x: 0, y: 0 }],
    bbox: { x1: -0.7, y1: -0.1, x2: 0.7, y2: 1.1 },
    category: 'Reference',
  },
  netlabel: {
    type: 'netlabel',
    label: 'Net label',
    prefix: '',
    defaultValue: 'out',
    valueKind: 'netname',
    valueHint: 'Names the net it touches. Labels with the same name are connected. Name it to probe it easily.',
    pins: [{ name: 'net', x: 0, y: 0 }],
    bbox: { x1: -0.2, y1: -0.5, x2: 3, y2: 0.5 },
    category: 'Reference',
  },
};

export const PART_ORDER: PartType[] = [
  'resistor',
  'capacitor',
  'inductor',
  'vsource',
  'isource',
  'ground',
  'netlabel',
  'diode',
  'npn',
  'pnp',
  'nmos',
  'pmos',
];
