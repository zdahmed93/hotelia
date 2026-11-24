/** Minimal logger interface, injectable so that tests stay silent and can assert warnings. */
export interface Logger {
  info(message: string): void;
  warn(message: string): void;
}

export const consoleLogger: Logger = {
  info: (message) => console.info(`[llm] ${message}`),
  warn: (message) => console.warn(`[llm] ${message}`),
};

export const silentLogger: Logger = {
  info: () => undefined,
  warn: () => undefined,
};
