/**
 * A small structured logger: one JSON object per line on stderr.
 * Never pass secrets or whole environment objects as fields.
 */

const LEVELS = ["debug", "info", "warn", "error"] as const;
export type Level = (typeof LEVELS)[number];
export type Fields = Record<string, unknown>;

export interface Logger {
  debug(message: string, fields?: Fields): void;
  info(message: string, fields?: Fields): void;
  warn(message: string, fields?: Fields): void;
  error(message: string, fields?: Fields): void;
}

export type Sink = (line: string) => void;

const stderrSink: Sink = (line) => {
  process.stderr.write(`${line}\n`);
};

function parseLevel(value: string | undefined): Level {
  return LEVELS.find((level) => level === value) ?? "info";
}

export function createLogger(
  scope: string,
  minLevel: Level = parseLevel(process.env.LOG_LEVEL),
  sink: Sink = stderrSink,
): Logger {
  const threshold = LEVELS.indexOf(minLevel);
  const write = (level: Level, message: string, fields: Fields = {}): void => {
    if (LEVELS.indexOf(level) < threshold) return;
    sink(JSON.stringify({ time: new Date().toISOString(), level, scope, message, ...fields }));
  };
  return {
    debug: (message, fields) => write("debug", message, fields),
    info: (message, fields) => write("info", message, fields),
    warn: (message, fields) => write("warn", message, fields),
    error: (message, fields) => write("error", message, fields),
  };
}

/** A logger that drops everything; for tests and pure code paths. */
export const silentLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};
