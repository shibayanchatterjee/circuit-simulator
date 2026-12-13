import { PARTS } from './parts';
import type { Component, Point, Rotation } from './types';

/** Rotate a local point by quarter turns clockwise (screen y points down). */
export function rotatePoint(p: Point, rot: Rotation): Point {
  let { x, y } = p;
  for (let i = 0; i < rot; i++) {
    const nx = -y;
    y = x;
    x = nx;
  }
  // Avoid -0 so keys like "0,0" stay stable.
  return { x: x + 0, y: y + 0 };
}

export interface PlacedPin extends Point {
  compId: string;
  pin: string;
}

export function pinPositions(c: Component): PlacedPin[] {
  return PARTS[c.type].pins.map((p) => {
    const r = rotatePoint(p, c.rotation);
    return { compId: c.id, pin: p.name, x: c.x + r.x, y: c.y + r.y };
  });
}

export function componentBounds(c: Component) {
  const b = PARTS[c.type].bbox;
  const corners = [
    rotatePoint({ x: b.x1, y: b.y1 }, c.rotation),
    rotatePoint({ x: b.x2, y: b.y2 }, c.rotation),
  ];
  return {
    x1: c.x + Math.min(corners[0].x, corners[1].x),
    y1: c.y + Math.min(corners[0].y, corners[1].y),
    x2: c.x + Math.max(corners[0].x, corners[1].x),
    y2: c.y + Math.max(corners[0].y, corners[1].y),
  };
}

export const key = (p: Point) => `${p.x},${p.y}`;

export const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

/** True when p lies on the axis-aligned segment a-b (endpoints included). */
export function onSegment(p: Point, a: Point, b: Point): boolean {
  if (a.x === b.x && p.x === a.x) {
    return p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
  }
  if (a.y === b.y && p.y === a.y) {
    return p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x);
  }
  return false;
}

/** Orthogonal route from a to b: horizontal first, then vertical. */
export function routeL(a: Point, b: Point, verticalFirst = false): Point[] {
  if (a.x === b.x || a.y === b.y) return [b];
  const corner = verticalFirst ? { x: a.x, y: b.y } : { x: b.x, y: a.y };
  return [corner, b];
}

/** Drop repeated points and merge collinear runs. */
export function simplifyPolyline(points: Point[]): Point[] {
  const dedup: Point[] = [];
  for (const p of points) {
    if (!dedup.length || !samePoint(dedup[dedup.length - 1], p)) dedup.push(p);
  }
  if (dedup.length < 3) return dedup;
  const out: Point[] = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const a = out[out.length - 1];
    const b = dedup[i];
    const c = dedup[i + 1];
    const collinear = (a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y);
    if (!collinear) out.push(b);
  }
  out.push(dedup[dedup.length - 1]);
  return out;
}
