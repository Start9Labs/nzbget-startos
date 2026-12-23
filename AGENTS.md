# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

## This repo

- **Never change `sharedVolumePath`, and store a volume's id, not its name.** qBittorrent and the Arr packages mount each volume at the same path and import by the path NZBGet reports.
- **When NZBGet adds a native path option or moves a diskstate field, update `assets/rename-volume-paths.py`.** Config changes must go through `nzbgetConf.update`, including on replay.
- **Read `store.json` in `main` through a selector that excludes `sharedVolumeNames`.** The `volume-paths` oneshot writes it, and a whole-store `.const()` restarts the service on every rename.
