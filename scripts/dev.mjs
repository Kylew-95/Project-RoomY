import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const backendDir = path.join(rootDir, "backend");
const frontendDir = path.join(rootDir, "frontend");
const isWin = process.platform === "win32";

const args = new Set(process.argv.slice(2));
const runBackend = !args.has("--frontend-only");
const runFrontend = !args.has("--backend-only");

function resolveBackendPython() {
  const venvWin = path.join(backendDir, ".venv", "Scripts", "python.exe");
  const venvPosix = path.join(backendDir, ".venv", "bin", "python");
  if (isWin && fs.existsSync(venvWin)) return venvWin;
  if (!isWin && fs.existsSync(venvPosix)) return venvPosix;
  return isWin ? "python" : "python3";
}

function prefixStream(stream, label, colorCode) {
  let buffer = "";
  const prefix = `\x1b[${colorCode}m[${label}]\x1b[0m `;
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.length > 0) {
        process.stdout.write(`${prefix}${line}\n`);
      }
    }
  });
  stream.on("end", () => {
    if (buffer.length > 0) {
      process.stdout.write(`${prefix}${buffer}\n`);
    }
  });
}

const children = [];
let shuttingDown = false;

function stopAll(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed && child.pid) {
      if (isWin) {
        spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        child.kill("SIGTERM");
      }
    }
  }
  setTimeout(() => process.exit(exitCode), 300);
}

function startProcess(label, colorCode, command, commandArgs, cwd, extraOptions = {}) {
  const child = spawn(command, commandArgs, {
    cwd,
    env: { ...process.env, FORCE_COLOR: "1" },
    stdio: ["ignore", "pipe", "pipe"],
    ...extraOptions,
  });

  prefixStream(child.stdout, label, colorCode);
  prefixStream(child.stderr, label, colorCode);

  child.on("exit", (code) => {
    if (!shuttingDown) {
      console.log(`\x1b[${colorCode}m[${label}]\x1b[0m exited with code ${code ?? 0}`);
      stopAll(code ?? 0);
    }
  });

  child.on("error", (err) => {
    console.error(`\x1b[${colorCode}m[${label}]\x1b[0m failed to start:`, err.message);
    stopAll(1);
  });

  children.push(child);
  return child;
}

if (runBackend) {
  const pythonBin = resolveBackendPython();
  console.log("Starting FastAPI backend at http://localhost:8000 ...");
  startProcess(
    "backend",
    "36",
    pythonBin,
    ["-m", "uvicorn", "main:app", "--reload", "--host", "127.0.0.1", "--port", "8000"],
    backendDir
  );
}

if (runFrontend) {
  console.log("Starting Next.js frontend at http://localhost:3000 ...");
  const npmCmd = isWin ? "npm.cmd" : "npm";
  startProcess("frontend", "35", npmCmd, ["run", "dev"], frontendDir, { shell: isWin });
}

console.log("Press Ctrl+C to stop both servers.\n");

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
