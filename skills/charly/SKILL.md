---
name: charly
description: Use when asked to build, deploy, start, stop, inspect or check containers, VMs or boxes with OpenCharly (charly).
---

# charly

charly builds boxes (container and VM images) from a project, a directory with a `charly.yml`, and
runs them as deployments on this machine.

## Which project

Every `charly` MCP tool acts on the one project its server was started in, and no tool can change
that. Unless the user configured their own, it is an **empty** project. So when the box list comes
back empty, say that the tool may be looking at an empty project, and ask for the path of the right
one; do not report "no boxes" until you have listed that one. For any other project use the shell and
name it:

```sh
charly -C /srv/app box list boxes
```

## Tools

The MCP tools cover box lists, checks, agent teams, tmux and SSH tunnels. Each is named
`charly__<command>` with dots written as `-`, for example `charly__box-list-boxes`.

## Shell commands

These have no MCP tool. A command that reads a project takes `-C <project>`; one that acts on an
existing deployment does not need it.

```sh
charly status                                   # every deployment on this machine
charly -C <project> box build <box>
charly -C <project> deploy add <name> <box>
charly start <name>
charly stop <name>
charly logs <name>
charly deploy del <name> --dry-run              # what a removal would take away
```

`charly <command> --help` shows the arguments.

## Before you delete or rebuild

1. For a deployment, run the removal with `--dry-run`. For an agent team or worker, whose tools end
   in `-delete`, list it first.
2. Show the user the result and wait for a yes. Their request alone is enough only for a deployment
   its project's `charly.yml` marks `disposable: true`; if you cannot find that mark, ask.
3. Then run it: `charly deploy del <name> --assume-yes`.
