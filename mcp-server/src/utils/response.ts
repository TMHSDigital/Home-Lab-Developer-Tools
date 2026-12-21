import {
  SSHError,
  SSHConnectionError,
  SSHAuthError,
  SSHTimeoutError,
  CommandFailedError,
  DryRunError,
} from "./errors.js";

/** What every tool handler returns. */
export type TextResult = {
  content: { type: "text"; text: string }[];
  isError?: true;
};

/** Text for a dry-run result; later steps of multi-step tools depend on real output. */
export const DRY_RUN_NOTE = "Nothing was run (HOMELAB_DRY_RUN). Tools that run several commands stop at the first one.";

export function errorResponse(error: unknown): TextResult {
  if (error instanceof DryRunError) {
    return { content: [{ type: "text" as const, text: `${error.message}\n${DRY_RUN_NOTE}` }] };
  }
  if (error instanceof SSHError) {
    const parts: string[] = [`[${error.name}] ${error.message}`];

    if (error.command) {
      parts.push(`Command: ${error.command}`);
    }

    const suggestion = getErrorSuggestion(error);
    if (suggestion) {
      parts.push(`Suggestion: ${suggestion}`);
    }

    return {
      content: [{ type: "text" as const, text: parts.join("\n") }],
      isError: true,
    };
  }
  if (error instanceof Error) {
    return {
      content: [{ type: "text" as const, text: error.message }],
      isError: true,
    };
  }
  return {
    content: [{ type: "text" as const, text: "An unknown error occurred." }],
    isError: true,
  };
}

export function getErrorSuggestion(error: SSHError): string | null {
  if (error instanceof SSHConnectionError) {
    if (error.node && error.node !== "default") return `Check the host and port in the "${error.node}" entry in HOMELAB_NODES.`;
    return "Check that the Pi is powered on and reachable. Verify HOMELAB_PI_HOST is correct.";
  }
  if (error instanceof SSHAuthError) {
    if (error.node && error.node !== "default") return `Check user and keyPath in the "${error.node}" entry in HOMELAB_NODES.`;
    return "Verify HOMELAB_PI_KEY_PATH points to a valid private key and HOMELAB_PI_USER is correct.";
  }
  if (error instanceof SSHTimeoutError) {
    return "The Pi may be under heavy load or unreachable. Try again or check network connectivity.";
  }
  if (error instanceof CommandFailedError) {
    return "The command failed on the Pi. Check the error output above for details.";
  }
  return null;
}
