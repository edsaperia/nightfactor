// The address's switches read with names in any case (src/urlParams.ts; Ed, question 694).
import { describe, expect, it } from 'vitest';
import { switches } from '../src/urlParams';

describe('switches: names in any case', () => {
  it('finds a switch whatever the case of its name or of the name asked for', () => {
    const p = switches('?CRUISE=Max&cruiseloop&Autopilot=0&replay=AbC');
    expect(p.get('cruise')).toBe('Max');
    expect(p.has('cruiseLoop')).toBe(true);
    expect(p.get('autopilot')).toBe('0');
    expect(p.get('REPLAY')).toBe('AbC'); // values as given
    expect(p.has('perf')).toBe(false);
    expect(p.get('perf')).toBeNull();
  });
  it('keeps the first of a name given twice, as URLSearchParams does', () => {
    expect(switches('a=1&A=2').get('a')).toBe('1');
  });
});
