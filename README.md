# openclaw-plugin

Gives the agent of an [OpenClaw](https://openclaw.ai) Gateway the tools of
[charly](https://github.com/opencharly/charly), the command that builds container and VM images
("boxes") and runs them as deployments.

The plugin starts charly's own MCP server, `charly mcp serve --stdio`, and adds a skill that tells
the agent when to use its tools and when to use the shell.

**The agent gets full access to charly.** Its tools can delete agent teams and workers, and through
the shell it can delete deployments. charly asks nobody before a tool call. To take a tool away, name
it in `~/.openclaw/openclaw.json`, merged into what is there:

```json
{ "tools": { "deny": ["charly__agentteams-team-delete"] } }
```

That does not stop an agent that has a shell from running `charly` there: deny `"exec"` too if that
matters.

## Install

You need Node.js with npm, OpenClaw (tested with 2026.12.16), and
[charly installed](https://opencharly.ai/start/install/) where the Gateway finds it: on the `PATH`
of the Gateway's service, which can be shorter than your shell's.

```sh
git clone https://github.com/opencharly/openclaw-plugin && cd openclaw-plugin
npm install && npm run build
openclaw plugins install "npm-pack:$(npm pack --silent)" --force --accept-capabilities
```

`--force` is needed because the package is a local file, and `--accept-capabilities` agrees to let
the plugin run the MCP server. The running Gateway loads the plugin at once; the first call can take
a minute, while charly compiles its MCP server. To check it, ask your
agent to call the charly `version` tool; it answers with a version such as `2026.351.0027`. If
there is no such tool, `charly` is usually missing from the `PATH` of the Gateway's service.

## Choose your project

A charly project is a directory with a `charly.yml`. The server starts in an empty one the plugin
ships (`project/`), so a tool such as the box list returns nothing until you name yours. Add your
own server under the same name to `~/.openclaw/openclaw.json`, merged into what is there; it takes the place of the plugin's:

```json
{ "mcp": { "servers": { "charly": {
  "command": "charly", "args": ["mcp", "serve", "--stdio"],
  "env": { "CHARLY_PROJECT_DIR": "/path/to/project" },
  "connectionTimeoutMs": 180000, "requestTimeoutMs": 600000
} } } }
```

The Gateway uses the change from the next agent turn on, without a restart. To check it, ask for the
box list: it now names your project's boxes. The long timeouts are for large projects, which charly
can take more than a minute to load.

## Test

`npm test` checks the package and charly's MCP server. A test marked `todo` fails because of the
charly issue it names. `test/live.sh` runs against the Gateway of
this machine: it reinstalls the plugin, restarts the Gateway and makes paid model calls. Set
`CHARLY_PROJECT` to a project directory to include the project tests.
