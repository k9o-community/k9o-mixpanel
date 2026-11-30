/**
 * ExtensionError — typed error envelope.
 *
 * Extension-emitted errors carry a typed `<SLUG_SCREAMING>_*` code. Tests using
 * `.rejects.toThrow("<message>")` keep passing because ExtensionError extends
 * Error and preserves the original message.
 *
 *  - Extension errors use `<SLUG_SCREAMING_CASE>_*` prefix in code field
 *  - Gateway-substrate errors use `K9O_*` prefix (extension correctly doesn't emit those)
 */

export class ExtensionError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.name = "ExtensionError";
  }
}

/** MIXPANEL_* codes emitted by src/ (messages are unchanged from the pre-seam code). */
export const MixpanelErrorCode = {
  VALIDATION_ERROR: "MIXPANEL_VALIDATION_ERROR",
  CREDENTIAL_BROKER_UNAVAILABLE: "MIXPANEL_CREDENTIAL_BROKER_UNAVAILABLE",
  EGRESS_FAILED: "MIXPANEL_EGRESS_FAILED",
} as const;
