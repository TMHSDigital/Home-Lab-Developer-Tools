# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability, please report it responsibly:

1. **Do not** open a public issue
2. Email the maintainer or use GitHub's private vulnerability reporting
3. Include steps to reproduce and potential impact

## Scope

This project connects to remote hosts via SSH. Security considerations:

- SSH private keys must never be committed to the repository
- The server reads its settings only from the environment the MCP client passes (the `env` block of the client config); it does not load a `.env` file. Keep that client config out of version control. `.env` is gitignored in case you keep local notes there
- MCP tools execute commands on remote hosts -- review tool actions before running
- Tools with destructive or state-changing actions require explicit `confirm=true` parameters: `homelab_piReboot`, `homelab_backupRun`, `homelab_backupRestore`, `homelab_volumeBackup`, `homelab_certRenew`, `homelab_nodeExec`, `homelab_serviceRestart`, `homelab_composeUp`, `homelab_composeDown`, `homelab_adguardFilterToggle`, `homelab_adguardRewriteSet`, `homelab_alertSilence`, `homelab_systemdControl`, `homelab_grafanaImport`, `homelab_dockerPrune`, `homelab_backupForget` (except with `dryRun=true`), and `homelab_aptUpdate` when `upgrade=true`. Called with `confirm: false`, they return a preview of the command and run nothing; a call that omits `confirm` fails input validation (`homelab_aptUpdate` is the exception: `confirm` is optional and only needed with `upgrade=true`)

## Runtime Command Guard

`execSSH` blocks a focused set of catastrophic command patterns before opening an SSH connection:

- `rm -rf /` (and `--no-preserve-root` variant)
- `mkfs` targeting a block device
- `dd` writing to a block device
- Fork bomb (`:(){ :|:& };:`)
- `chmod -R 777 /`
- Piping a remote download to a shell (`curl ... | sh`, `wget ... | bash`)
- `shutdown -h`, `halt`, `poweroff` (note: `shutdown -r` used by `homelab_piReboot` is explicitly allowed)

To bypass the guard (not recommended): set `HOMELAB_ALLOW_DANGEROUS_COMMANDS=true`.

## Credentials

- Passwords, tokens and request bodies are sent to the node on standard input, never on a command line, because every user of the node can read command lines in its process list. The exception is `homelab_nodeExec`, which runs your command line as you wrote it.
- Every tool result, error, preview and dry run passes a filter that replaces the values of `HOMELAB_*` settings whose names contain `PASSWORD`, `TOKEN`, `SECRET` or similar with `****`, also in JSON, URL, base64 and hex form. Values shorter than three characters and the well-known defaults `admin`, `changeme` and `password` are not hidden, so change those defaults. If a password is also an ordinary word, that word is hidden in all output.
- The filter knows only the credentials in this server's settings. Logs and command output can contain other secrets that live on the node.

## Dry-Run Mode

Set `HOMELAB_DRY_RUN=true` to make tools return the command they would execute (the first one, for tools that run several) without opening an SSH connection. Unsafe commands are still rejected in dry-run mode.

## Best Practices

- Use SSH key-based authentication (no passwords)
- Store SSH keys with restrictive permissions (600)
- Use environment variables for all connection details
- Review MCP tool output before acting on it in automation
