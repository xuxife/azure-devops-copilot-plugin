# Azure DevOps Copilot Plugin [Preview]

The Azure DevOps Copilot Plugin brings your Azure DevOps work into the [GitHub Copilot App](https://github.com/apps/desktop) so you can review and act on it without leaving your Copilot session.

> [!WARNING]
> This is a preview release. It is not supported for production workloads and may change without notice.

## Features

- See **My Work** across Azure DevOps.
- Browse and update work items.
- Review and manage pull requests.
- Connect pull requests and work items.
- Work through an interactive Azure DevOps canvas in the GitHub Copilot App.

## Installation

### Marketplace

Add `https://github.com/microsoft/azure-devops-copilot-plugin` as a Copilot marketplace, then select **Azure DevOps Copilot Plugin** from its catalog.

## Usage

Open the **Azure DevOps** canvas in the GitHub Copilot App to view My Work, work items, and pull requests for your Azure DevOps projects.

### Fork: reuse an Azure CLI sign-in on Linux

This fork (`xuxife/azure-devops-copilot-plugin`) turns this on by default on
Linux. On the machine running the Canvas backend, sign in once with the official
Azure CLI's normal browser-based `/usr/bin/az login` if you aren't already signed
in. Complete any browser or MFA step there, not inside the Canvas. The Canvas uses
the CLI's default profile for that Linux user (`~/.azure`); it does not use a
custom `AZURE_CONFIG_DIR`. Other platforms keep the upstream behavior.

Install the fork in place of the upstream plugin (they share the plugin name and
Canvas ID):

```sh
copilot plugin uninstall azure-devops-copilot-plugin
copilot plugin install xuxife/azure-devops-copilot-plugin
```

To opt out, set `AZURE_DEVOPS_CANVAS_AZURE_CLI_AUTH=0` in the **host process
environment**. For local development without installing, start Copilot with
`--plugin-dir /absolute/path/to/this/checkout`.

Open the **Azure DevOps** Canvas. It uses
[Azure CLI's token command](https://learn.microsoft.com/en-us/cli/azure/account#az-account-get-access-token)
once per backend process, with a ten-second limit and no interactive prompt. The
backend keeps the ADO bearer in memory; the Canvas never writes it to disk or
shows it in the UI or logs. Only the Azure CLI maintains its existing cache.
If CLI authentication is unavailable, expires, or ADO refuses it, use the
**Microsoft** sign-in button in the Canvas. The Canvas does not silently try
again in that process.

**Sign out** clears the Canvas credentials and prevents silent CLI sign-in for
the rest of that backend process, including other Canvas panels in the same
session. It does not sign out the Azure CLI. A fresh session can use the same CLI
login again; to opt out, start the next session with the environment flag set
to `0`.

For a read-only smoke test, launch two fresh sessions from different repositories
with the same CLI login and the same local checkout. Open the local Canvas in
each and confirm an existing work item loads without clicking sign-in. If the
host exposes each Canvas's loopback URL, use the following in each backend
after its startup panel finishes. Substitute the current backend URL and an
organization you can read; this prints only auth state and the project count.

```sh
base=http://127.0.0.1:12345
nonce=$(curl -fsS "$base/api/config" | jq -er .apiNonce)
curl -fsS -H "x-canvas-nonce: $nonce" "$base/api/auth/status" |
  jq -e '.auth | {isAuthenticated, authType} | select(.isAuthenticated and .authType == "azure-cli")'
curl -fsS -H "x-canvas-nonce: $nonce" "$base/api/projects?organization=fabrikam" |
  jq -e '{projectCount: (.projects | length)}'
```

The focused automated check does not read the CLI store or contact Azure DevOps.
Run it from `extensions/azure-devops` in two independent Node processes:

```sh
(
  for run in 1 2; do
    node --experimental-vm-modules --test --test-name-pattern='Azure CLI' canvas-server.test.mjs || exit 1
  done
)
```
