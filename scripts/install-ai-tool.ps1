# Compila lo strumento mdnotes_for_AI e lo installa, con la sua skill, tra le skill
# di Claude Code (~/.claude/skills/multidimensional-notes).

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

cargo build --release -p mdnotes-cli --manifest-path (Join-Path $root 'Cargo.toml')
if ($LASTEXITCODE -ne 0) { throw 'Compilazione di mdnotes_for_AI non riuscita.' }

$configDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME '.claude' }
$dest = Join-Path $configDir 'skills\multidimensional-notes'
New-Item -ItemType Directory -Force $dest | Out-Null
Copy-Item (Join-Path $root 'target\release\mdnotes_for_AI.exe') $dest -Force
# Fino al 10 dicembre 2026 lo strumento si chiamava mdnotes.exe.
Remove-Item (Join-Path $dest 'mdnotes.exe') -ErrorAction SilentlyContinue
Copy-Item (Join-Path $root 'ai\skill\SKILL.md') $dest -Force

Write-Host "Strumento e skill installati in $dest"
