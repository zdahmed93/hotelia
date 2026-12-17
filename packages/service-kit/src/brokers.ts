/** `host:port,host:port` → list (KAFKA_BROKERS). */
export const parseBrokers = (value: string): string[] =>
  value
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean);
