import { BadGatewayException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { parseNbcRate } from './nbc-rate.service.js';

describe('parseNbcRate', () => {
  it('reads the USD→KHR rate exactly, newest day first', () => {
    expect(
      parseNbcRate([
        { date: '2026-12-10', base: 'USD', quote: 'KHR', rate: 4075.0 },
        { date: '2026-12-11', base: 'USD', quote: 'KHR', rate: 4073.0 },
      ]),
    ).toEqual({ rate: '4073.0000', date: '2026-12-11' });
  });

  it('keeps decimals up to the column scale and ignores other pairs', () => {
    expect(
      parseNbcRate([
        { date: '2026-12-11', base: 'EUR', quote: 'KHR', rate: 4440 },
        { date: '2026-12-11', base: 'USD', quote: 'KHR', rate: '4073.25' },
      ]),
    ).toEqual({ rate: '4073.2500', date: '2026-12-11' });
  });

  it('rejects answers without a sensible USD→KHR rate (502)', () => {
    expect(() => parseNbcRate({ error: 'down' })).toThrow(BadGatewayException);
    expect(() => parseNbcRate([])).toThrow('no USD→KHR rate');
    expect(() =>
      parseNbcRate([{ date: '2026-12-11', base: 'USD', quote: 'KHR', rate: 4.073 }]),
    ).toThrow('outside');
    expect(() =>
      parseNbcRate([{ date: '2026-12-11', base: 'USD', quote: 'KHR', rate: 'abc' }]),
    ).toThrow(BadGatewayException);
    expect(() =>
      parseNbcRate([{ date: 'today', base: 'USD', quote: 'KHR', rate: 4073 }]),
    ).toThrow('no USD→KHR rate');
  });
});
