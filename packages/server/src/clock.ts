/** Milliseconds since 1970. Services take a clock so that tests can move time forward. */
export type Clock = () => number;

export const systemClock: Clock = () => Date.now();
