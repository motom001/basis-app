/** An error a person can act on: HTTP status, translated message, and details for the page. */
export class PackageError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "PackageError";
  }
}
