# Circuit Simulator

A browser-based schematic editor and (soon) SPICE simulator, in the spirit of Cadence / LTspice.

## Run it

Needs Node.js 18 or newer.

```bash
npm install
npm run dev        # opens http://localhost:5173
npm test           # unit tests
npm run build      # production build in dist/
```

## What it does

**Schematic editor**
- Parts: resistor, capacitor, inductor, voltage and current sources, ground, net label, diode, NPN/PNP, NMOS/PMOS.
- Place on a snap grid, rotate (`R`), drag to move, box-select, delete, copy/cut/paste/duplicate (`Ctrl+C/X/V/D`).
- Orthogonal wires (`W`) that end automatically on a pin or wire; `/` flips the corner.
- Net labels name a net; labels with the same name are connected without a wire.
- Live connectivity: junction dots, red squares on unconnected pins, net names per pin.
- Undo/redo, save/open `.json` (analysis settings are saved too), browser autosave, zoom and pan.

**Simulation** (ngspice compiled to WebAssembly via `eecircuit-engine`, running in a Web Worker)
- Operating point, transient, AC sweep and DC sweep, set from the toolbar. `Ctrl+Enter` runs.
- Sources accept `5`, `DC 5`, `SIN(0 1 1k)`, `PULSE(0 5 0 1n 1n 1m 2m)`, `PWL(...)`, `AC 1`.
- Signal generator editor for sources: pick DC, sine, pulse, square, triangle, PWL, exponential or FM,
  fill in labelled fields and see a live waveform preview. "Edit as text" shows the SPICE value.
- Built-in models: 1N4148, 1N4001, 1N5819, LED_RED, 2N3904, 2N2222, BC547, 2N3906, NMOS, PMOS, 2N7000.
  MOSFETs take a size too: `NMOS W=20u L=1u`.
- Checks before running: missing ground, unconnected pins, bad values, unknown models, duplicate names,
  shorted sources, parts not connected to ground. Click an issue to highlight the part.
- Netlist view with copy and `.cir` download (works in LTspice or desktop ngspice).

**Results**
- Plots with hover readout, drag-to-zoom, double-click to reset, and a second axis for currents.
- AC sweeps show magnitude (dB) and phase on log-frequency plots.
- Operating point shows node voltages on the schematic plus a voltage/current table.
- Probe tool (`P`): click a wire or pin to plot its voltage, a part to plot its current.

**Examples menu**: voltage divider, RC low-pass, RC step response, half-wave rectifier,
common-emitter amplifier, CMOS inverter, RLC band-pass.

## Layout

```
src/model/     plain TypeScript: types, part library, geometry, connectivity (nets),
               SPICE value parsing, file format, example circuits
src/sim/       netlist builder, pre-run checks, model library, ngspice worker, result mapping
src/results/   toolbar analysis controls, results panel, plot, netlist dialog
src/editor/    canvas, symbols, palette, inspector, editor state (reducer)
```

The first simulation downloads the ngspice engine (about 20 MB); later runs are instant.
The test suite (`npm test`) runs every example through the real engine.

## Next

- Digital logic (gates, flip-flops) with a mixed-signal simulation mode
- Subcircuits / hierarchical blocks and user-supplied `.model` / `.lib` files
- Parameter sweeps and measurements (rise time, gain, bandwidth)
