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

## Host Keys

Before logging in, the server checks that the machine answering is really your node. It never accepts or saves a key by itself, and there is no setting that turns the check off.

A node's key is trusted when it matches one of these:

1. **A pinned key**, if set: `HOMELAB_PI_HOST_KEY` for the default node, `"hostKey"` in a `HOMELAB_NODES` entry for any other node (a string or a list). The value is a fingerprint (`SHA256:...`) or a public key line (`ssh-ed25519 AAAA...`). A pin decides alone: known_hosts is then used only for revoked keys, and only when `HOMELAB_KNOWN_HOSTS` is set.
2. **known_hosts** otherwise: the file in `HOMELAB_KNOWN_HOSTS`, or the standard OpenSSH files (`~/.ssh/known_hosts` and the system-wide one). Hashed names, wildcards, ports and `@revoked` lines work. Host certificates (`@cert-authority`) and settings in `~/.ssh/config` are not used.

### First connection

If you have already used `ssh` from this computer to the same host name or address and port, nothing is needed. The name must be the same: an entry for `raspberrypi.local` does not cover the node's IP address.

Otherwise:

1. On the node itself (keyboard and screen, or another connection you already trust), run `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`.
2. On the computer that runs this server, either run `ssh pi@raspberrypi.local` once and answer `yes` only if the fingerprint is the same, or put the fingerprint in `HOMELAB_PI_HOST_KEY`.

If the server runs under another account or in a container, it does not see your own `known_hosts`: use the pin, or `HOMELAB_KNOWN_HOSTS`. Do not take a key from `ssh-keyscan` without comparing it: it reports whatever machine answers.

### When a key has changed

The connection is refused before any login. This is expected after the node's system was reinstalled; otherwise treat it as another machine posing as your node. If you expected it, compare the new fingerprint as in step 1, then run `ssh-keygen -R <host>` and `ssh` once more, or update the pin.

## Runtime Command Guard

`execSSH` refuses a short list of catastrophic commands before it opens an SSH connection:

- Deleting the root directory, a system directory such as `/etc`, or all of `/home`: `rm` with any form of the recursive option
- `mkfs`, `dd`, `tee`, `wipefs` or a redirect that writes to a block device
- A fork bomb
- `chmod` that recursively opens `/` to everyone
- Running a download as a program (`curl ... | sh`, `bash <(curl ...)`)
- Switching the node off: `shutdown` without `-r`, `halt`, `poweroff`, `init 0` and the `systemctl` forms. Restarting stays possible, because `homelab_piReboot` needs it

It reads the command as a shell would, so quotes, option order, `sudo` and `sh -c` make no difference. It is still only a last safety net against accidents, not a barrier: a script file, a variable or an encoded command gets past it. What keeps tool arguments from becoming commands is that every value is passed as one quoted argument, and what limits damage is the SSH user you configure. Review every `homelab_nodeExec` call yourself.

To turn the guard off (not recommended): set `HOMELAB_ALLOW_DANGEROUS_COMMANDS=true`.

## Credentials

- Passwords, tokens and request bodies are sent to the node on standard input, never on a command line, because every user of the node can read command lines in its process list. The exception is `homelab_nodeExec`, which runs your command line as you wrote it.
- Every tool result, error, preview and dry run passes a filter that replaces the values of `HOMELAB_*` settings whose names contain `PASSWORD`, `TOKEN`, `SECRET` or similar with `****`, also in JSON, HTML, URL, base64 and hex form. This is a second line of defense with limits: it misses a value that is split over lines, cut in half by a length limit, or encoded in another way, and it finds values shorter than six characters only as whole words. Values shorter than three characters and the well-known defaults `admin`, `changeme` and `password` are not hidden, so change those defaults. If a password is also an ordinary word, that word is hidden in all output, which also shows that it is the password: use long random ones.
- The filter knows only the credentials in this server's settings. Logs and command output can contain other secrets that live on the node.

## Dry-Run Mode

Set `HOMELAB_DRY_RUN=true` to make tools return the command they would execute (the first one, for tools that run several) without opening an SSH connection. Unsafe commands are still rejected in dry-run mode.

## Best Practices

- Use SSH key-based authentication (no passwords)
- Store SSH keys with restrictive permissions (600)
- Use environment variables for all connection details
- Review MCP tool output before acting on it in automation
