# NZBGet

## Documentation

- [Using NZBGet](https://github.com/nzbgetcom/nzbget/blob/develop/docs/HOW_TO_USE.md) — configuration and operation.
- [JSON-RPC API](https://github.com/nzbgetcom/nzbget/tree/develop/docs/api) — programmatic control.
- [Extensions](https://github.com/nzbgetcom/nzbget/tree/develop/docs/extensions) — optional download processing.

## What you get on StartOS

A password-protected web interface, shared download storage, and automatic connection credentials for compatible Arr packages.

## Getting set up

1. Choose where downloads go: give NZBGet read/write access to a StartOS shared volume under its **Shared Volumes** controls, or install FileBrowser Quantum or NextExplorer.
2. Complete **Set Admin Password** and save the returned credentials.
3. Complete **Set Download Location**, choosing the shared volume or file manager and a folder in it. For NextExplorer, include the location name, such as `Files/nzbget`.
4. Open **Web Interface** and sign in. Configure your Usenet provider under **Settings → NEWS-SERVERS**, using the provider's host, port, credentials and TLS settings.
5. Save and reload the NZBGet settings, then add an NZB or connect an Arr application.

## Connecting Arr services

In Sonarr, Radarr, Lidarr, Shelfarr or Prowlarr, run **Connect NZBGet**. Each application uses its own category. Existing qBittorrent connections are not removed.

For Sonarr, Radarr, Lidarr and Shelfarr, give the application access to the same shared volume, or select the same file manager under **Media Storage**. NZBGet's completed-download paths must be accessible there at the same absolute path. No remote path mapping is needed. Prowlarr sends downloads but does not import files.

Use **Disconnect NZBGet** in an application to remove only its managed `NZBGet (StartOS)` connection. Manually named download clients remain untouched. Keep the managed NZBGet categories when editing its settings.

## Shared volumes

Every shared volume you give NZBGet access to appears inside it at `/mnt/volumes/<volume name>`, for example as a category destination. Read/write access lets NZBGet create, change and delete any file on that volume; read-only access lets it only read.

- **Keep Unfinished Downloads on Local Storage** in **Set Download Location** assembles and unpacks downloads in NZBGet's own storage and moves each finished download to the shared volume, which suits slow or external drives. NZBGet's storage then needs room for everything in progress.
- **Renaming a volume** restarts NZBGet. The paths of queued and finished downloads and the category folders follow the new name. Use a name without backslashes, line breaks, or `${`. If you use the **RequiredDir** setting for that volume, also avoid commas and semicolons.
- If the download volume is revoked, read-only, offline, or has a name NZBGet cannot use, **Download Location** explains why NZBGet did not start. Fix the problem in StartOS or pick another download location. **Shared Volumes** reports which grants mounted and which are unavailable.

## Password and storage changes

**Set Admin Password** also resets your password and restarts NZBGet. Arr connection credentials are separate and remain valid.

**Set Download Location** restarts NZBGet but does not move files. Finish or remove queued downloads before changing the folder or volume, or turning local storage for unfinished downloads on or off. Do not change the managed authentication, listener or directory settings inside NZBGet; use the StartOS actions instead.

## Backups

NZBGet backups include settings, credentials and queue state, but not downloaded media. Back up the selected file manager too. A shared volume is never part of NZBGet's backup; select it in the StartOS backup itself. A restored shared volume is a new volume: give NZBGet access to it and run **Set Download Location** again. Existing queue entries do not automatically follow the restored copy. Retry unfinished downloads that still refer to the original volume. With **Keep Unfinished Downloads on Local Storage**, partially downloaded files are not backed up; if an unfinished download fails after a restore, download it again from NZBGet's history.

If you publish the interface through a tunnel to hide your home IP, send NZBGet's outbound traffic through that tunnel too; otherwise news servers and sites it fetches NZBs from still see your home IP. No change is needed when the tunnel is only for reachability.
