# Warehoused contracts

What the Warehoused repositories agree on:

- `schemas`: Zod schemas and types for REST, live updates, device events and commands
- `storage`: positions inside the buildings, aisles and temperature areas
- `layout`: positions of sites, docks and parking, and the routes between them

## Install

```sh
pnpm add https://github.com/warehoused/warehoused-contracts/releases/download/v0.5.0/contracts.tgz
```

## Release

Before 1.0, a new minor version may break clients, so all repositories move together. From 1.0, only add within a major version. Change `version` in `package.json` and `CONTRACT_VERSION` together, merge, then push a matching tag such as `v0.5.0`. The workflow checks, builds and attaches `contracts.tgz` to a GitHub release.
