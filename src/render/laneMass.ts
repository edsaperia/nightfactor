// stub: the shape only, so the tests can be seen failing before the motion is written
export const MASS = { overshoot: { limit: 0.1 }, sweep: { accel: 1 } };
export function springTo(_s: { x: number; v: number }, _t: number, _tv: number, _o: number, _z: number, _dt: number): void {}
export function softLimit(x: number, _l: number): number { return x; }
export function sweepStep(_s: { x: number; v: number }, _g: number, _vm: number, _a: number, _dt: number): void {}
export class LaneBody { offset = 0; step(..._a: number[]): number { return 0; } leanStep(..._a: number[]): number { return 0; } }
export class RiderBody { torso = 0; head = 0; step(..._a: number[]): void {} }
