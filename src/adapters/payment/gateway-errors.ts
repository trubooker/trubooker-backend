export class GatewayUnavailableError extends Error {
  constructor(public readonly gateway: string, message?: string) {
    super(message || `${gateway} is unavailable`);
    this.name = 'GatewayUnavailableError';
  }
}

/** True only when the gateway itself is down (timeout, no response, 5xx, 429). 4xx = our fault, no fallback. */
export function isGatewayDown(error: any): boolean {
  if (!error) return false;
  if (!error.response) return true;
  const status = error.response.status;
  return status >= 500 || status === 429;
}