import { describe, expect, it } from 'vitest';

import { createLogger, type LogLevel, silentLogger } from './logger.ts';

function capture(level: LogLevel = 'debug') {
  const lines: string[] = [];
  const logger = createLogger(level, (_at, line) => lines.push(line));
  const parsed = () => lines.map((line) => JSON.parse(line) as Record<string, unknown>);
  return { logger, lines, parsed };
}

describe('createLogger', () => {
  it('writes one JSON line per call with the level, message, time and fields', () => {
    const { logger, parsed } = capture();
    logger.info('hello', { n: 1 });
    expect(parsed()[0]).toMatchObject({ level: 'info', msg: 'hello', n: 1 });
    expect(typeof parsed()[0]?.time).toBe('string');
  });

  it('drops lines below the configured level', () => {
    const { logger, lines } = capture('warn');
    logger.debug('d');
    logger.info('i');
    logger.warn('w');
    logger.error('e');
    expect(lines).toHaveLength(2);
  });

  it('adds a child logger’s fields to every line', () => {
    const { logger, parsed } = capture();
    logger.child({ tool: 'x' }).info('m', { ms: 5 });
    expect(parsed()[0]).toMatchObject({ tool: 'x', ms: 5 });
  });

  it('silentLogger writes nothing and chains', () => {
    expect(() => {
      silentLogger.debug('d');
      silentLogger.child({ a: 1 }).error('e');
    }).not.toThrow();
  });
});
