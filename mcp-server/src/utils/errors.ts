export class SSHError extends Error {
  public readonly command?: string;

  constructor(message: string, command?: string) {
    super(message);
    this.name = "SSHError";
    this.command = command;
  }
}

export class SSHConnectionError extends SSHError {
  constructor(host: string, public readonly node?: string) {
    super(`Cannot connect to ${host}. Verify the host is reachable and SSH is running.`);
    this.name = "SSHConnectionError";
  }
}

export class SSHAuthError extends SSHError {
  constructor(message?: string, public readonly node?: string, userHost?: string) {
    super(
      message ?? (userHost ? `SSH authentication failed for ${userHost}.` :
        "SSH authentication failed. Check your key path (HOMELAB_PI_KEY_PATH) and username (HOMELAB_PI_USER)."),
    );
    this.name = "SSHAuthError";
  }
}

/**
 * The node's host key is not trusted, so no login was tried. The suggestion
 * is part of the message because fan-out results show only that.
 */
export class SSHHostKeyError extends SSHError {
  constructor(reason: string, suggestion?: string) {
    super(suggestion ? `${reason}\nSuggestion: ${suggestion}` : reason);
    this.name = "SSHHostKeyError";
  }
}

export class SSHTimeoutError extends SSHError {
  constructor(timeoutMs: number, commandStarted = false) {
    super(
      commandStarted
        ? `SSH command timed out after ${timeoutMs}ms. The remote command may still be running; ` +
            "check the host before retrying a state-changing operation."
        : `SSH connection timed out after ${timeoutMs}ms.`,
    );
    this.name = "SSHTimeoutError";
  }
}

export class CommandFailedError extends SSHError {
  public readonly exitCode: number;

  constructor(command: string, exitCode: number, stderr: string) {
    super(stderr.trim() || `Command exited with code ${exitCode}`, command);
    this.name = "CommandFailedError";
    this.exitCode = exitCode;
  }
}

/**
 * Raised by execSSH in HOMELAB_DRY_RUN mode instead of returning output, so
 * no tool can mistake the plan for real command output. errorResponse turns
 * it into a normal (non-error) result describing the planned command.
 */
export class DryRunError extends SSHError {
  public readonly host: string;

  constructor(host: string, command: string) {
    super(`[dry-run] would execute on ${host}: ${command}`, command);
    this.name = "DryRunError";
    this.host = host;
  }
}

export class UnsafeCommandError extends SSHError {
  constructor(command: string, pattern: string) {
    super(
      `Refused to execute potentially destructive command (matched: ${pattern}). ` +
        `Set HOMELAB_ALLOW_DANGEROUS_COMMANDS=true to override.`,
      command,
    );
    this.name = "UnsafeCommandError";
  }
}
