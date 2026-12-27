# Warehoused contracts

What the Warehoused repositories agree on:

- `schemas`: Zod schemas and types for REST, live updates, device events and commands
- `layout`: positions of sites, docks and parking, and the routes between them

## Install

```sh
pnpm add https://github.com/warehoused/warehoused-contracts/releases/download/v0.1.0/contracts.tgz
```

## Release

Within a major version, only add. Change `version` in `package.json` and `CONTRACT_VERSION` together, merge, then push a matching tag such as `v0.2.0`. The workflow checks, builds and attaches `contracts.tgz` to a GitHub release.
