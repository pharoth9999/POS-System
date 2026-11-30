import { BadRequestException } from '@nestjs/common';
import { ParseIdPipe } from './parse-id.pipe.js';

describe('ParseIdPipe', () => {
  const pipe = new ParseIdPipe();

  it.each(['1', '42', '9223372036854775807'])('accepts %s', (id) => {
    expect(pipe.transform(id)).toBe(id);
  });

  it.each(['0', '-1', '01', '1.5', 'abc', '', '9223372036854775808'])('rejects %s', (id) => {
    expect(() => pipe.transform(id)).toThrow(BadRequestException);
  });
});
