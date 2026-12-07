import type { PartType } from '../model/types';

export interface DeviceModel {
  name: string;
  /** Which part types may use this model. */
  parts: PartType[];
  description: string;
  /** The .model card. */
  card: string;
  /** Instance parameters added when the user gives none (MOSFET size). */
  instanceDefaults?: string;
}

/**
 * Built-in model library. Diode and BJT cards are the widely published
 * vendor/SPICE models; the MOSFETs are simple level 1 models good for learning.
 */
export const MODELS: DeviceModel[] = [
  {
    name: '1N4148',
    parts: ['diode'],
    description: 'Small-signal switching diode',
    card: '.model 1N4148 D(Is=2.52n Rs=0.568 N=1.752 Cjo=4p M=0.4 tt=20n Iave=200m Vpk=75 BV=100 IBV=100u)',
  },
  {
    name: '1N4001',
    parts: ['diode'],
    description: '1 A rectifier diode',
    card: '.model 1N4001 D(Is=14.11n N=1.984 Rs=33.89m Ikf=94.81 Xti=3 Eg=1.11 Cjo=25.89p M=.44 Vj=.3245 Fc=.5 Bv=75 Ibv=10u Tt=5.7u)',
  },
  {
    name: '1N5819',
    parts: ['diode'],
    description: '1 A Schottky diode',
    card: '.model 1N5819 D(Is=31.7u Rs=.051 N=1.373 Cjo=110p M=.35 Eg=.69 Xti=2 Iave=1 Vpk=40)',
  },
  {
    name: 'LED_RED',
    parts: ['diode'],
    description: 'Red LED, about 1.8 V forward',
    card: '.model LED_RED D(Is=93.2p Rs=42m N=3.73 Cjo=2.97p M=.333 Vj=.75 Tt=4.32u BV=5 IBV=10u)',
  },
  {
    name: '2N3904',
    parts: ['npn'],
    description: 'General-purpose NPN',
    card: '.model 2N3904 NPN(Is=6.734f Xti=3 Eg=1.11 Vaf=74.03 Bf=416.4 Ne=1.259 Ise=6.734f Ikf=66.78m Xtb=1.5 Br=.7371 Nc=2 Isc=0 Ikr=0 Rc=1 Cjc=3.638p Mjc=.3085 Vjc=.75 Fc=.5 Cje=4.493p Mje=.2593 Vje=.75 Tr=239.5n Tf=301.2p Itf=.4 Vtf=4 Xtf=2 Rb=10)',
  },
  {
    name: '2N2222',
    parts: ['npn'],
    description: 'General-purpose NPN, higher current',
    card: '.model 2N2222 NPN(Is=14.34f Xti=3 Eg=1.11 Vaf=74.03 Bf=255.9 Ne=1.307 Ise=14.34f Ikf=.2847 Xtb=1.5 Br=6.092 Nc=2 Isc=0 Ikr=0 Rc=1 Cjc=7.306p Mjc=.3416 Vjc=.75 Fc=.5 Cje=22.01p Mje=.377 Vje=.75 Tr=46.91n Tf=411.1p Itf=.6 Vtf=1.7 Xtf=3 Rb=10)',
  },
  {
    name: 'BC547',
    parts: ['npn'],
    description: 'European general-purpose NPN',
    card: '.model BC547 NPN(Is=7.049f Xti=3 Eg=1.11 Vaf=62.79 Bf=290 Ne=1.38 Ise=6.068f Ikf=.1 Xtb=1.5 Br=6.67 Nc=2 Isc=0 Ikr=0 Rc=1.79 Cjc=4.39p Mjc=.3 Vjc=.75 Fc=.5 Cje=11.5p Mje=.33 Vje=.75 Tr=10n Tf=530p Itf=1 Vtf=2 Xtf=0 Rb=10)',
  },
  {
    name: '2N3906',
    parts: ['pnp'],
    description: 'General-purpose PNP',
    card: '.model 2N3906 PNP(Is=1.41f Xti=3 Eg=1.11 Vaf=18.7 Bf=180.7 Ne=1.5 Ise=0 Ikf=80m Xtb=1.5 Br=4.977 Nc=2 Isc=0 Ikr=0 Rc=2.5 Cjc=9.728p Mjc=.5776 Vjc=.75 Fc=.5 Cje=8.063p Mje=.3677 Vje=.75 Tr=33.42n Tf=179.3p Itf=.4 Vtf=4 Xtf=6 Rb=10)',
  },
  {
    name: 'NMOS',
    parts: ['nmos'],
    description: 'Generic level 1 NMOS, Vth 0.7 V',
    card: '.model NMOS NMOS(LEVEL=1 VTO=0.7 KP=110u GAMMA=0.4 LAMBDA=0.04 PHI=0.65)',
    instanceDefaults: 'W=10u L=1u',
  },
  {
    name: 'PMOS',
    parts: ['pmos'],
    description: 'Generic level 1 PMOS, Vth -0.7 V',
    card: '.model PMOS PMOS(LEVEL=1 VTO=-0.7 KP=50u GAMMA=0.57 LAMBDA=0.05 PHI=0.8)',
    instanceDefaults: 'W=20u L=1u',
  },
  {
    name: '2N7000',
    parts: ['nmos'],
    description: 'Small-signal power NMOS, Vth about 2 V',
    card: '.model 2N7000 NMOS(LEVEL=1 VTO=2.0 KP=0.1 LAMBDA=0.01 RD=1 RS=0.5 CGSO=20p CGDO=5p)',
    instanceDefaults: 'W=1 L=1',
  },
];

const byName = new Map(MODELS.map((m) => [m.name.toUpperCase(), m]));

export function findModel(name: string): DeviceModel | undefined {
  return byName.get(name.trim().toUpperCase());
}

export function modelsFor(part: PartType): DeviceModel[] {
  return MODELS.filter((m) => m.parts.includes(part));
}
