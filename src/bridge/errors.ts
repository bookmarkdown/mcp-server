export type BridgeErrorCode =
  | 'BRIDGE_UNAVAILABLE'
  | 'EXTENSION_NOT_CONNECTED'
  | 'UNSUPPORTED_OPERATION'
  | 'REQUEST_TIMEOUT'
  | 'EXTENSION_DISCONNECTED'
  | 'EXTENSION_OPERATION_FAILED'
  | 'REQUEST_CANCELLED'
  | 'BRIDGE_BUSY'
  | 'INVALID_EXTENSION_RESPONSE'
  | 'INTERNAL_ERROR' | 'CURSOR_EXPIRED' | 'INVALID_CURSOR' | 'TAB_NOT_READABLE' | 'PAGE_CHANGED' | 'SNAPSHOT_TOO_LARGE';

const safeMessages: Record<BridgeErrorCode, string> = {
  CURSOR_EXPIRED: 'Snapshot expired or evicted. Start a new read without cursor.',
  INVALID_CURSOR: 'Cursor does not match this operation, tab or mode.',
  TAB_NOT_READABLE: 'Tab is unavailable, protected or has no active content script. Reload an eligible HTTP(S) tab and retry.',
  PAGE_CHANGED: 'Tab closed or navigated. Start a new read without cursor.',
  SNAPSHOT_TOO_LARGE: 'Too many matching tabs. Narrow the window, domain or search filter.',

  BRIDGE_UNAVAILABLE: 'The local WebSocket bridge is unavailable.',
  EXTENSION_NOT_CONNECTED: 'No matching authenticated extension is available. Open the local settings page on the computer running the server (http://127.0.0.1:38472/ by default) and use one-click pairing, or open BMD Settings > MCP, test with the Browser extension pairing token, save and enable the bridge. Then wait for Connected and call devices.list again. The Agent Bearer token is separate.',
  UNSUPPORTED_OPERATION: 'The extension does not support the requested browser operation.',
  REQUEST_TIMEOUT: 'The extension did not answer before the request timed out.',
  EXTENSION_DISCONNECTED: 'The extension disconnected before the request completed.',
  EXTENSION_OPERATION_FAILED: 'The extension reported that the operation failed.',
  REQUEST_CANCELLED: 'The MCP request was cancelled.',
  BRIDGE_BUSY: 'The bridge has reached its in-flight request limit.',
  INVALID_EXTENSION_RESPONSE: 'The extension returned an invalid response.',
  INTERNAL_ERROR: 'The bridge could not complete the request.',
};

export class BridgeError extends Error {
  public constructor(
    public readonly code: BridgeErrorCode,
    message: string = safeMessages[code],
  ) {
    super(message);
    this.name = 'BridgeError';
  }
}

export function asBridgeError(error: unknown): BridgeError {
  return error instanceof BridgeError ? error : new BridgeError('INTERNAL_ERROR');
}
