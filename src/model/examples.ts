import { defaultSimSettings, type Component, type PartType, type Rotation, type Schematic, type SimSettings, type Wire } from './types';
import { PARTS } from './parts';

const comp = (id: string, type: PartType, name: string, value: string, x: number, y: number, rotation: Rotation = 0): Component => ({
  id,
  type,
  name,
  value: value || PARTS[type].defaultValue,
  x,
  y,
  rotation,
});
const gnd = (id: string, x: number, y: number) => comp(id, 'ground', 'GND', '', x, y);
const label = (id: string, text: string, x: number, y: number) => comp(id, 'netlabel', 'LABEL', text, x, y);
const wire = (id: string, ...pts: [number, number][]): Wire => ({ id, points: pts.map(([x, y]) => ({ x, y })) });
const sim = (patch: (s: SimSettings) => void): SimSettings => {
  const s = defaultSimSettings();
  patch(s);
  return s;
};

function rc(prefix: string, source: string, r: string, c: string, settings: SimSettings): Schematic {
  return {
    version: 1,
    components: [
      comp('c-v1', 'vsource', 'V1', source, 4, 8),
      comp('c-r1', 'resistor', 'R1', r, 10, 4),
      comp('c-c1', 'capacitor', 'C1', c, 16, 8, 1),
      gnd('c-g1', 4, 12),
      gnd('c-g2', 16, 12),
      label(`${prefix}-l1`, 'out', 19, 4),
    ],
    wires: [
      wire('w-1', [4, 6], [4, 4], [8, 4]),
      wire('w-2', [12, 4], [16, 4], [16, 6]),
      wire('w-3', [4, 10], [4, 12]),
      wire('w-4', [16, 10], [16, 12]),
      wire(`${prefix}-w5`, [16, 4], [19, 4]),
    ],
    sim: settings,
  };
}

/** RC low-pass filter: the default circuit, set up for an AC sweep. */
export const rcLowPass: Schematic = rc(
  'lp',
  'SIN(0 1 1k)',
  '1k',
  '100n',
  sim((s) => {
    s.analysis = 'ac';
    s.ac = { start: '10', stop: '1meg', pointsPerDecade: '20', sourceId: 'c-v1' };
    s.tran = { stop: '5m', step: '5u' };
  }),
);

const rcStep = rc(
  'st',
  'PULSE(0 5 0 1u 1u 5m 10m)',
  '1k',
  '1u',
  sim((s) => {
    s.analysis = 'tran';
    s.tran = { stop: '20m', step: '20u' };
  }),
);

const divider: Schematic = {
  version: 1,
  components: [
    comp('dv-v1', 'vsource', 'V1', '10', 4, 8),
    comp('dv-r1', 'resistor', 'R1', '10k', 12, 6, 1),
    comp('dv-r2', 'resistor', 'R2', '10k', 12, 12, 1),
    gnd('dv-g1', 4, 14),
    gnd('dv-g2', 12, 16),
    label('dv-l1', 'out', 15, 9),
  ],
  wires: [
    wire('dv-w1', [4, 6], [4, 4], [12, 4]),
    wire('dv-w2', [12, 8], [12, 10]),
    wire('dv-w3', [4, 10], [4, 14]),
    wire('dv-w4', [12, 14], [12, 16]),
    wire('dv-w5', [12, 9], [15, 9]),
  ],
  sim: sim((s) => {
    s.analysis = 'op';
    s.dc = { sourceId: 'dv-v1', start: '0', stop: '10', step: '0.1' };
  }),
};

const rectifier: Schematic = {
  version: 1,
  components: [
    comp('hr-v1', 'vsource', 'V1', 'SIN(0 10 50)', 4, 8),
    comp('hr-d1', 'diode', 'D1', '1N4001', 10, 4),
    comp('hr-c1', 'capacitor', 'C1', '100u', 16, 8, 1),
    comp('hr-r1', 'resistor', 'RL', '1k', 22, 8, 1),
    gnd('hr-g1', 10, 12),
    label('hr-l1', 'out', 25, 4),
    label('hr-l2', 'in', 4, 2),
  ],
  wires: [
    wire('hr-w1', [4, 6], [4, 4], [8, 4]),
    wire('hr-w2', [12, 4], [22, 4], [22, 6]),
    wire('hr-w3', [16, 4], [16, 6]),
    wire('hr-w4', [4, 10], [4, 12], [22, 12], [22, 10]),
    wire('hr-w5', [16, 10], [16, 12]),
    wire('hr-w6', [22, 4], [25, 4]),
    wire('hr-w7', [4, 4], [4, 2]),
  ],
  sim: sim((s) => {
    s.analysis = 'tran';
    s.tran = { stop: '100m', step: '50u' };
  }),
};

const ceAmp: Schematic = {
  version: 1,
  components: [
    comp('ce-q1', 'npn', 'Q1', '2N3904', 16, 12),
    comp('ce-rc', 'resistor', 'RC', '4.7k', 17, 6, 1),
    comp('ce-re', 'resistor', 'RE', '1k', 17, 18, 1),
    comp('ce-r1', 'resistor', 'R1', '47k', 12, 6, 1),
    comp('ce-r2', 'resistor', 'R2', '10k', 12, 18, 1),
    comp('ce-cin', 'capacitor', 'Cin', '10u', 8, 12),
    comp('ce-vin', 'vsource', 'Vin', 'SIN(0 20m 1k)', 4, 16),
    comp('ce-vcc', 'vsource', 'Vcc', '12', 30, 10),
    gnd('ce-g1', 17, 22),
    gnd('ce-g2', 12, 22),
    gnd('ce-g3', 4, 20),
    gnd('ce-g4', 30, 14),
    label('ce-l1', 'vcc', 19, 4),
    label('ce-l2', 'vcc', 30, 6),
    label('ce-l3', 'out', 20, 9),
    label('ce-l4', 'in', 4, 10),
  ],
  wires: [
    wire('ce-w1', [17, 8], [17, 10]),
    wire('ce-w2', [17, 14], [17, 16]),
    wire('ce-w3', [17, 20], [17, 22]),
    wire('ce-w4', [12, 8], [12, 16]),
    wire('ce-w5', [12, 12], [14, 12]),
    wire('ce-w6', [12, 20], [12, 22]),
    wire('ce-w7', [12, 4], [17, 4]),
    wire('ce-w8', [17, 4], [19, 4]),
    wire('ce-w9', [30, 8], [30, 6]),
    wire('ce-w10', [30, 12], [30, 14]),
    wire('ce-w11', [4, 14], [4, 12], [6, 12]),
    wire('ce-w12', [10, 12], [12, 12]),
    wire('ce-w13', [4, 18], [4, 20]),
    wire('ce-w14', [17, 9], [20, 9]),
    wire('ce-w15', [4, 12], [4, 10]),
  ],
  sim: sim((s) => {
    s.analysis = 'tran';
    s.tran = { stop: '5m', step: '5u' };
    s.ac = { start: '10', stop: '10meg', pointsPerDecade: '20', sourceId: 'ce-vin' };
  }),
};

const inverter: Schematic = {
  version: 1,
  components: [
    comp('in-vdd', 'vsource', 'VDD', '5', 4, 8),
    comp('in-vin', 'vsource', 'Vin', '0', 10, 14),
    comp('in-mp', 'pmos', 'M1', 'PMOS W=20u L=1u', 18, 8),
    comp('in-mn', 'nmos', 'M2', 'NMOS W=10u L=1u', 18, 14),
    gnd('in-g1', 4, 12),
    gnd('in-g2', 10, 18),
    gnd('in-g3', 19, 18),
    label('in-l1', 'vdd', 4, 4),
    label('in-l2', 'vdd', 19, 4),
    label('in-l3', 'out', 22, 11),
    label('in-l4', 'in', 10, 10),
  ],
  wires: [
    wire('in-w1', [4, 6], [4, 4]),
    wire('in-w2', [4, 10], [4, 12]),
    wire('in-w3', [10, 16], [10, 18]),
    wire('in-w4', [19, 10], [19, 12]),
    wire('in-w5', [19, 11], [22, 11]),
    wire('in-w6', [16, 8], [14, 8], [14, 14], [16, 14]),
    wire('in-w7', [10, 12], [10, 11], [14, 11]),
    wire('in-w8', [19, 6], [19, 4]),
    wire('in-w9', [19, 16], [19, 18]),
    wire('in-w10', [10, 11], [10, 10]),
  ],
  sim: sim((s) => {
    s.analysis = 'dc';
    s.dc = { sourceId: 'in-vin', start: '0', stop: '5', step: '0.02' };
  }),
};

const bandPass: Schematic = {
  version: 1,
  components: [
    comp('bp-v1', 'vsource', 'V1', 'DC 0 AC 1', 4, 8),
    comp('bp-l1', 'inductor', 'L1', '10m', 8, 4),
    comp('bp-c1', 'capacitor', 'C1', '1u', 14, 4),
    comp('bp-r1', 'resistor', 'R1', '100', 18, 8, 1),
    gnd('bp-g1', 4, 12),
    gnd('bp-g2', 18, 12),
    label('bp-l', 'out', 21, 4),
  ],
  wires: [
    wire('bp-w1', [4, 6], [4, 4], [6, 4]),
    wire('bp-w2', [10, 4], [12, 4]),
    wire('bp-w3', [16, 4], [18, 4], [18, 6]),
    wire('bp-w4', [18, 4], [21, 4]),
    wire('bp-w5', [4, 10], [4, 12]),
    wire('bp-w6', [18, 10], [18, 12]),
  ],
  sim: sim((s) => {
    s.analysis = 'ac';
    s.ac = { start: '10', stop: '100k', pointsPerDecade: '50', sourceId: 'bp-v1' };
  }),
};

export interface Example {
  name: string;
  description: string;
  schematic: Schematic;
}

export const EXAMPLES: Example[] = [
  { name: 'Voltage divider', description: 'Operating point: two resistors halve 10 V', schematic: divider },
  { name: 'RC low-pass filter', description: 'AC sweep: -3 dB at about 1.6 kHz', schematic: rcLowPass },
  { name: 'RC step response', description: 'Transient: a capacitor charging through a resistor', schematic: rcStep },
  { name: 'Half-wave rectifier', description: 'Transient: diode and smoothing capacitor on 50 Hz', schematic: rectifier },
  { name: 'Common-emitter amplifier', description: 'Transient: 2N3904 stage with a gain of about 4.5', schematic: ceAmp },
  { name: 'CMOS inverter', description: 'DC sweep: transfer curve of a PMOS/NMOS pair', schematic: inverter },
  { name: 'RLC band-pass', description: 'AC sweep: series resonance near 1.6 kHz', schematic: bandPass },
];
