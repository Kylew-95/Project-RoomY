# Starts both the FastAPI backend (port 8000) and Next.js frontend (port 3000).
# Press Ctrl+C to stop both cleanly.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
node scripts/dev.mjs
