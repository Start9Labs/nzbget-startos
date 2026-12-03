#!/usr/bin/env python3
"""Move NZBGet's recorded shared-volume paths to their current names, as root.

The argument is JSON: the `known` name map the caller has persisted, the
desired `names`, and old-to-new path-prefix `renames`. The output is JSON: the
`names` the files now reflect, which the caller persists before running this
again until `done` is true. A committed journal is replayed, never recomputed,
so an interrupted batch cannot move a path twice.
"""
import json
import os
import re
import sys

CONFIG = "/config/nzbget.conf"
QUEUE = "/config/queue"
JOURNAL = "/config/.volume-rename.json"
SUFFIX = ".volume-rename"

REQUEST = json.loads(sys.argv[1])
RENAMES = [
    (old.encode("utf-8"), new.encode("utf-8"))
    for old, new in REQUEST["renames"].items()
]
CONFIG_LINE = re.compile(rb"^(\s*([^#=\s]+)\s*=\s*)(.*?)(\s*)$")
# main.ts writes these under current names before this runs.
MANAGED_KEYS = {b"DestDir", b"InterDir"}


def moved(path):
    """The path under its volume's new prefix, or None when it is unaffected."""
    for old, new in RENAMES:
        if path == old or path.startswith(old + b"/"):
            return new + path[len(old) :]
    return None


def rewrite(data, line_path):
    """The content with every recorded path moved, or None when none moved."""
    out = []
    changed = False
    for line in data.splitlines(keepends=True):
        body = line.rstrip(b"\r\n")
        ending = line[len(body) :]
        new = line_path(body)
        if new is not None:
            line = new + ending
            changed = True
        out.append(line)
    return b"".join(out) if changed else None


def config_line(body):
    match = CONFIG_LINE.match(body)
    if not match or match.group(2) in MANAGED_KEYS:
        return None
    value = moved(match.group(3))
    return None if value is None else match.group(1) + value + match.group(4)


def candidates():
    """Files NZBGet records absolute paths in, with the reader for their lines."""
    if os.path.isfile(CONFIG):
        yield CONFIG, config_line
    if os.path.isdir(QUEUE):
        for name in sorted(os.listdir(QUEUE)):
            path = os.path.join(QUEUE, name)
            # Diskstate files hold one string field per line; logs hold none.
            if os.path.isfile(path) and not name.endswith((".log", SUFFIX)):
                yield path, moved


def fsync_dir(path):
    fd = os.open(path, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def write_durably(path, data, like):
    """Writes the file with the owner and mode of `like`."""
    stat = os.stat(like)
    with open(path, "wb") as out:
        out.write(data)
        out.flush()
        os.fsync(out.fileno())
    os.chown(path, stat.st_uid, stat.st_gid)
    os.chmod(path, stat.st_mode & 0o7777)


def commit(files):
    for path in files:
        if os.path.exists(path + SUFFIX):
            os.replace(path + SUFFIX, path)
    for directory in {os.path.dirname(path) for path in files}:
        fsync_dir(directory)


def respond(names, done, message=""):
    print(json.dumps({"names": names, "done": done, "message": message}))
    sys.exit(0)


if os.path.exists(JOURNAL):
    with open(JOURNAL) as f:
        journal = json.load(f)
    commit(journal["files"])
    if journal["names"] != REQUEST["known"]:
        respond(journal["names"], False, "Finished an interrupted volume rename")
    os.remove(JOURNAL)
    fsync_dir(os.path.dirname(JOURNAL))

for path, _ in candidates():
    if os.path.exists(path + SUFFIX):
        os.remove(path + SUFFIX)

if not RENAMES:
    respond(REQUEST["names"], True)

files = []
for path, line_path in candidates():
    with open(path, "rb") as f:
        data = rewrite(f.read(), line_path)
    if data is not None:
        write_durably(path + SUFFIX, data, path)
        files.append(path)

if not files:
    respond(REQUEST["names"], True)

with open(JOURNAL + SUFFIX, "w") as out:
    json.dump({"names": REQUEST["names"], "files": files}, out)
    out.flush()
    os.fsync(out.fileno())
os.replace(JOURNAL + SUFFIX, JOURNAL)
fsync_dir(os.path.dirname(JOURNAL))
commit(files)
respond(
    REQUEST["names"],
    False,
    "Moved recorded paths: "
    + ", ".join(f"{old} -> {new}" for old, new in REQUEST["renames"].items())
    + f" in {len(files)} file(s)",
)
