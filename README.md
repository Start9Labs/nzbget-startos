<p align="center">
  <img src="icon.svg" alt="NZBGet Logo" width="21%">
</p>

# NZBGet on StartOS

> Everything not listed in this document should behave the same as upstream
> NZBGet. If a feature, setting, or behavior is not mentioned here, the upstream
> documentation is accurate and fully applicable — see the Documentation section
> of `instructions.md` for links.

[NZBGet](https://github.com/nzbgetcom/nzbget) downloads, repairs and unpacks Usenet binaries.

## Table of Contents

- [Image and Container Runtime](#image-and-container-runtime)
- [Volume and Data Layout](#volume-and-data-layout)
- [File Models](#file-models)
- [Dependencies](#dependencies)
- [Network Access and Interfaces](#network-access-and-interfaces)
- [Installation and First-Run Flow](#installation-and-first-run-flow)
- [Actions](#actions)
- [Tasks](#tasks)
- [Health Checks](#health-checks)
- [Backups and Restore](#backups-and-restore)
- [Limitations and Differences](#limitations-and-differences)
- [Quick Reference for AI Consumers](#quick-reference-for-ai-consumers)

## Image and Container Runtime

A thin wrapper around upstream `nzbgetcom/nzbget` runs in `nzbget-sub` on x86_64 and aarch64. The root `Dockerfile` upgrades Alpine's `ca-certificates-bundle` and copies the system trust bundle over NZBGet's private default `${AppDir}/cacert.pem`, failing the build if that file is empty or retains the compromised emSign ECC Root CA - G3. The layer is temporary until upstream's own bundle excludes that root. TLS verification is enabled by default; a `CertStore` set to another path is left to the user. The upstream entrypoint drops privileges to uid/gid 1000. A `volume-paths` oneshot moves recorded shared-volume paths (see below), then a `prepare` oneshot creates missing download directories without changing existing shared-directory permissions. Both run as root before NZBGet starts.

## Volume and Data Layout

Private queue and configuration state is separate from downloaded media and exported integration credentials.

| Volume | Mount | Contents |
| --- | --- | --- |
| `main` | `/config` | `nzbget.conf`, queue, NZBs, scripts, temporary files and logs |
| `startos` | Unmounted | `store.json` holding storage selection and integration password |
| `public` | Unmounted | `credentials.json` for dependent services |
| FileBrowser Quantum `data` | `/mnt/filebrowser`, read-write | Downloads when selected |
| NextExplorer `data` | `/mnt/nextexplorer`, read-write | Downloads beneath a selected location |
| Each granted shared volume | `/mnt/volumes/<volume name>`, read-only or read-write as granted | Downloads when selected; any other files the user shares |
| Package assets | `/assets`, read-only | `rename-volume-paths.py` |

The selected storage holds `<subfolder>/completed` (`DestDir`) and `<subfolder>/intermediate` (`InterDir`). With a shared volume and **Keep Unfinished Downloads on Local Storage**, `InterDir` is `/config/intermediate` on `main` instead: NZBGet assembles, repairs and unpacks there and moves the finished files to the volume, which onto another filesystem is a sequential copy. Mount paths match qBittorrent and the Arr services, so they import by the path NZBGet reports with no remote path mapping.

### Shared volumes

The manifest declares `sharedVolumes: true`, which requires StartOS 0.4.3. Every volume granted to NZBGet is mounted at `/mnt/volumes/<volume name>`, whether or not it is the download location; an offline one is skipped and mounted as an inaccessible placeholder. Grants are read with `getSharedVolumes(...).const()`, so granting, revoking, renaming, changing access, or a volume going offline or coming back restarts NZBGet. A read/write grant lets NZBGet create, overwrite and delete files anywhere on the volume, including through post-processing extensions and category destinations the user sets; a read-only grant lets it only read. On a network (CIFS) volume files cannot be chowned and appear owned by `nobody` with open permissions.

**Renames.** The mount path carries the volume's name, and NZBGet records absolute paths: each queued and history item's destination (`DestDir`, `FinalDir`) in its diskstate under `/config/queue`, file output paths there, and user-set paths such as `CategoryN.DestDir` in `nzbget.conf`. `store.json` keeps `sharedVolumeNames`, the name last synchronized into those paths for each volume id. Before NZBGet starts, the `volume-paths` oneshot runs `rename-volume-paths.py`, which rewrites the old prefix to the new one at the start of each diskstate line and each `nzbget.conf` value, leaving `DestDir` and `InterDir` (set by the package) and message logs alone. No file on the volume is touched. A revoked volume's paths move to the unusable prefix `/dev/null/shared-volumes/<id>`, so another volume granted under the same name never inherits them; granting the same volume again restores them under its current name. The script stages every rewritten file, commits a journal at `/config/.volume-rename.json`, then replaces the files; an interrupted batch is replayed from the journal before a new one starts.

## File Models

`startos/store.json` is seeded with schema defaults and changed by actions. Its storage choice (`storage`, `subfolder`, `sharedVolumeId` stored by id, never by name, and `incompleteOnLocal`) and generated integration password are watched reactively. `sharedVolumeNames` is written only by the `volume-paths` oneshot and is not watched. `main/nzbget.conf` is a flat, literal key/value file: the model preserves unknown upstream settings, including news-server credentials, without INI escaping.

On each startup the package reasserts authentication, disables authorized-IP bypass, fixes the listener and private state paths, applies the selected download directory and installs separate restricted integration credentials. The admin password is set through the password action and passed to the upstream entrypoint. Conflicting application settings revert on startup. Server, scheduling and other unmodeled settings remain user-owned.

`public/credentials.json` publishes the restricted integration username and password, not the admin password, together with the selected completed-download root. For a file manager that is `downloadPath`; for a shared volume `downloadPath` is null and `sharedVolume` is `{ id, subpath }`, the volume id and the `<subfolder>/completed` path inside it. Both are null before storage selection. Grants do not pass through dependency mounts: a dependent needs its own grant to the volume and mounts it at `/mnt/volumes/<volume name>`. Importers watch this path to follow storage changes without duplicating the selection. These credentials can manage downloads and read configuration but cannot save settings. They survive admin-password rotation and are regenerated from private state after restore.

## Dependencies

FileBrowser Quantum and NextExplorer are optional `exists` dependencies, enabled by the selected storage. When one of them is selected it must be installed before startup. A shared volume is not a dependency: it needs a read/write grant, nothing installed. NZBGet mounts its data read-write; the file manager need not be running. Missing storage prevents startup rather than writing into the container filesystem. No Arr application is required by NZBGet.

## Network Access and Interfaces

The `ui` interface on host `ui-multi` serves the HTTP web interface and authenticated JSON-RPC API on port 6789. Outbound connections reach user-configured news servers and indexer URLs.

## Installation and First-Run Flow

Critical prompts require an admin password and shared storage. Installation seeds package state; the first start copies the image's complete configuration before applying package settings. No upstream default-password listener is started. The user configures a news server in the web interface.

## Actions

Password generation stores and returns a copyable credential. Repetition deliberately rotates it and restarts NZBGet; wait for readiness before logging in. The restricted integration password is unchanged.

**Set Download Location** chooses a shared volume, FileBrowser Quantum or NextExplorer, and a folder. Shared volume choices are the volumes granted to NZBGet, listed by name and stored by id; read-only grants are listed but disabled, and with no grant the field is disabled with a pointer to StartOS's Shared Volumes controls. The action re-checks the grant when it runs and fails unless it is read/write. Storage selection restarts the service without moving or deleting existing files. Repeating the same selection is safe. Changing it while downloads are queued can leave paths referring to the old location; finish or remove queued work first.

## Tasks

A critical password prompt appears while the configured admin password is empty. A critical storage prompt appears while no storage is selected. Each clears when its action supplies the missing value and can return if that value is removed.

## Health Checks

| Check | Displayed | Meaning |
| --- | --- | --- |
| `primary` | Web Interface | Authenticated JSON-RPC `status` succeeds |
| `download-location` | Download Location | Replaces every daemon when the chosen shared volume is revoked, read-only or offline; always failing, naming the cause |
| `shared-volumes` | Shared Volumes | While any volume is granted: names the mounted volumes, or fails naming the offline ones |

**NZBGet does not start without its download volume.** Otherwise it would create its directories on the container's ephemeral filesystem or fail against the read-only placeholder. Restoring read/write access, the volume coming back, or choosing another location restarts it normally. Another granted volume being offline fails only `shared-volumes`.

The `primary` check calls authenticated JSON-RPC `status` with the SDK default grace period. Failure means the server is unavailable or authentication failed; inspect startup logs and storage permissions. Success does not establish news-server connectivity or successful acquisition.

## Backups and Restore

StartOS stops NZBGet and copies `main` and `startos`; temporary files and logs are excluded. Configuration, queue, source NZBs, scripts and both passwords survive. The derived public export is not backed up. Shared downloads are not captured: back up the selected file manager separately. A shared volume is its own item in a StartOS backup and is never part of this service's; a restored volume is a new volume with a new id and no grants, so grant it to NZBGet and run Set Download Location again. With **Keep Unfinished Downloads on Local Storage**, partial downloads in `/config/intermediate` are in this backup. Restored queue entries require their corresponding shared files, or must be retried.

## Limitations and Differences

1. Downloads require selected shared storage (a shared volume, FileBrowser Quantum or NextExplorer); private downloads are not offered.
2. Storage changes do not move queued or completed downloads.
3. Built-in update checks are disabled; update through StartOS. No news-server subscription or indexer is bundled.
4. Package-owned connection, authentication and path settings override conflicting UI edits at startup. Other upstream settings remain configurable in the UI.
5. No riscv64 image is supplied, and downgrades are not declared safe.
6. Shared volumes need StartOS 0.4.3 or later, which this package requires.
7. A rename rewrites paths NZBGet itself recorded. Paths stored by extensions in their own files are not rewritten.

## Quick Reference for AI Consumers

The package surface is summarized below.

```yaml
package_id: nzbget
image: nzbgetcom/nzbget # temporary CA-store layer in ./Dockerfile
architectures: [x86_64, aarch64]
subcontainers: [nzbget-sub]
volumes:
  main: /config
  startos: unmounted
  public: unmounted
file_models: [main/nzbget.conf, startos/store.json, public/credentials.json]
startos_managed_env_vars: [PUID, PGID, TZ, NZBGET_USER, NZBGET_PASS]
dependencies: [filebrowser, nextexplorer]
shared_volumes: every grant at /mnt/volumes/<name>, read-only or read-write as granted
interfaces:
  ui: {host_id: ui-multi, type: ui, port: 6789, protocol: http}
actions: [set-admin-password, set-download-location]
tasks:
  - {action: set-admin-password, severity: critical}
  - {action: set-download-location, severity: critical}
health_checks: [primary, download-location, shared-volumes]
oneshots: [volume-paths, prepare]
```
