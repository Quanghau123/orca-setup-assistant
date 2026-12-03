# Setup Assistant

Guided bilingual (**Tiếng Việt / English**) onboarding and environment setup wizard for new machines on **Windows**, **macOS**, and **Linux**.

## Features

- **Mandatory Language Gate:** Choose Vietnamese or English before starting (`BR-01`).
- **Whitelist-Only Preset Export & Import:** Export a clean `.json` setup template from a configured machine (strictly stripping tokens, passwords, VPN/VPS profiles, personal Git identity, chat history, and `MEMORY.md`), with a 2-column preview before saving.
- **Yes/No Guided Wizard (4 Groups):**
  1. Orca UI & Plugins (`dohaidang.vietnamese`, `stablyai.orca-github-vscode-theme`, `stablyai.orca-vscode-default-themes`, `satangbudsai.git-control`, `stablyai.orca-excalidraw`, `openvpn-auto`, `vps-manager`)
  2. CLI Tools & Git (`git`, `gh`, `glab` for `gitlab.com` and self-hosted GitLab, `node`/`npm`, `python`)
  3. AI Coding Assistants & Rules (`claude`, `codex`, `agy`, `AIAgent`)
  4. Bot Template, Local Voice & Orca Connectors (`Gengar SOUL.md`, `whisper-tiny` / `silero-vad`, GitHub / Linear / Slack / Google)
- **3-Stage GitLab Flow:** Install `glab` -> Idempotent User `PATH` setup -> RAM/`stdin` token verification & login (zero disk storage for tokens) or Terminal OAuth.
- **Real Verification & Sanitized Diagnostics:** Items only become `completed` after passing live verification; export a secret-scrubbed diagnostic report for remote support.

## Capabilities & Security

- `storage:own`: Persists wizard progress and language preference locally (never tokens).
- `notifications:show`: Reports background scan/action status.
- `workspace:read` & `workspace:write`: Finds and focuses local workspaces for terminal tabs.
- `terminal:send`: Opens Orca terminal tabs (`terminal.create`) for transparent package installation (`winget`/`brew`/`apt`/`orca plugin install`) and interactive OAuth/consent flows.
- No bundled executables or binaries; no `secrets:own` capability requested.
