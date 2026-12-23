import { spawn } from "node:child_process";
import { homedir } from "node:os";

const TIMEOUT_MS = 10_000;
const MAX_OUTPUT_BYTES = 64 * 1024;

function parseToken(stdout) {
    let data;
    try {
        data = JSON.parse(stdout);
    } catch {
        return { failure: "invalid token response" };
    }
    const accessToken = data?.accessToken;
    const expiry = data?.expires_on;
    if (
        typeof accessToken !== "string" ||
        !/^[A-Za-z0-9._~+/-]+=*$/.test(accessToken) ||
        accessToken.trim() !== accessToken ||
        data.tokenType !== "Bearer" ||
        !Number.isSafeInteger(expiry) ||
        !Number.isSafeInteger(expiry * 1000)
    ) {
        return { failure: "invalid token response" };
    }
    const expiresAt = expiry * 1000;
    if (expiresAt <= Date.now()) {
        return { failure: "token expired" };
    }
    return { token: { accessToken, expiresAt } };
}

function commandFailure(stderr) {
    if (/AADSTS(?:50076|50079|5300[0-4])\b/i.test(stderr)) {
        return "identity policy requires interaction or denied access";
    }
    if (/az login|interaction_required|login_required|invalid_grant/i.test(stderr)) {
        return "CLI login unavailable or expired";
    }
    return "token command failed";
}

export function acquireAzureCliToken(resource) {
    let cancel = () => {};
    const result = new Promise((resolve) => {
        let child;
        try {
            const home = homedir();
            child = spawn(
                "/usr/bin/az",
                ["account", "get-access-token", "--resource", resource, "--output", "json", "--only-show-errors"],
                {
                    cwd: home,
                    // The system launcher uses `env bash`. Do not inherit workspace
                    // PATH entries, shell startup hooks, or a redirected CLI cache.
                    env: {
                        HOME: home,
                        PATH: "/usr/bin:/bin",
                        AZURE_CORE_COLLECT_TELEMETRY: "no",
                        AZURE_EXTENSION_USE_DYNAMIC_INSTALL: "no",
                    },
                    shell: false,
                    stdio: ["ignore", "pipe", "pipe"],
                    detached: true,
                },
            );
        } catch {
            resolve({ failure: "CLI could not start" });
            return;
        }

        const stdout = [];
        const stderr = [];
        let outputBytes = 0;
        let settled = false;
        const finish = (value) => {
            settled = true;
            clearTimeout(timer);
            stdout.length = stderr.length = 0;
            resolve(value);
        };
        const stop = (failure) => {
            if (settled) return;
            // Kill the isolated Linux process group: the launcher starts Python,
            // which can otherwise outlive the launcher and keep the pipes open.
            if (child.pid) {
                try { process.kill(-child.pid, "SIGKILL"); } catch { /* Already exited. */ }
            }
            finish({ failure });
        };
        const timer = setTimeout(() => stop("token command timed out"), TIMEOUT_MS);
        cancel = () => stop("cancelled");
        const collect = (chunks) => (chunk) => {
            if (settled) return;
            outputBytes += chunk.length;
            if (outputBytes > MAX_OUTPUT_BYTES) stop("token command output exceeded limit");
            else chunks.push(chunk);
        };
        child.stdout.on("data", collect(stdout));
        child.stderr.on("data", collect(stderr));
        child.once("error", () => stop("CLI could not start"));
        child.once("close", (code) => {
            if (settled) return;
            const value = code === 0
                ? parseToken(Buffer.concat(stdout).toString("utf8"))
                : { failure: commandFailure(Buffer.concat(stderr).toString("utf8")) };
            finish(value);
        });
    });
    return { result, cancel };
}
