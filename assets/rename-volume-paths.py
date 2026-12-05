#!/usr/bin/env python3
"""Reconcile NZBGet diskstate and return pending config changes to the caller.

Each reply's name map is a checkpoint: persist it only after applying the
returned config changes, then call again until done. Replaying a checkpoint
must not overwrite config values that no longer match the recorded originals.
"""
import json
import os
import re
import stat
import sys

QUEUE = "/config/queue"
JOURNAL = "/state/.volume-rename.json"
SUFFIX = ".volume-rename"
QUEUE_PATH_FILES = re.compile(r"(?:queue|history|progress|files)(?:\.new)?|[0-9]+")
PATH_OPTIONS = {
    "certstore",
    "configtemplate",
    "securecert",
    "securekey",
    "unpackpassfile",
    "webdir",
}

REQUEST = json.load(sys.stdin)
RENAMES = [
    (old.encode("utf-8"), new.encode("utf-8"))
    for old, new in REQUEST["renames"].items()
]


def moved(path):
    for old, new in RENAMES:
        if path == old or path.startswith(old + b"/"):
            return new + path[len(old) :]
    return None


def rewrite(data):
    out = []
    changed = False
    for line in data.splitlines(keepends=True):
        body = line.rstrip(b"\r\n")
        new = moved(body)
        if new is not None:
            line = new + line[len(body) :]
            changed = True
        out.append(line)
    return b"".join(out) if changed else None


def moved_path_list(value):
    parts = re.split(rb"([,;])", value)
    for index in range(0, len(parts), 2):
        part = parts[index].strip()
        new = moved(part)
        if new is not None:
            if b"," in new or b";" in new:
                raise ValueError(
                    "Rename the shared volume without commas or semicolons "
                    "to preserve NZBGet's RequiredDir paths."
                )
            parts[index] = parts[index].replace(part, new, 1)
    return b"".join(parts)


def config_changes():
    changes = {}
    for key, value in (REQUEST["config"] or {}).items():
        name = key.lower()
        path = value.encode("utf-8")
        if name == "requireddir":
            new = moved_path_list(path)
        elif name in PATH_OPTIONS or re.fullmatch(r"category[0-9]+\.destdir", name):
            new = moved(path)
        else:
            continue
        if new is not None and new != path:
            changes[key] = [value, new.decode("utf-8")]
    return changes


def candidates():
    if os.path.isdir(QUEUE):
        with os.scandir(QUEUE) as files:
            for entry in files:
                if QUEUE_PATH_FILES.fullmatch(entry.name) and entry.is_file(
                    follow_symlinks=False
                ):
                    yield entry.name


def fsync_dir(path):
    fd = os.open(path, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def stage(path, data):
    attrs = os.stat(path)
    with open(path + SUFFIX, "xb") as out:
        out.write(data)
        out.flush()
        os.fchown(out.fileno(), attrs.st_uid, attrs.st_gid)
        os.fchmod(out.fileno(), stat.S_IMODE(attrs.st_mode))
        os.fsync(out.fileno())


def commit(files):
    if any(not QUEUE_PATH_FILES.fullmatch(name) for name in files):
        raise ValueError("Invalid queue filename in the volume rename journal")
    for name in files:
        path = os.path.join(QUEUE, name)
        try:
            attrs = os.lstat(path + SUFFIX)
        except FileNotFoundError:
            continue
        if not stat.S_ISREG(attrs.st_mode):
            raise ValueError("Invalid staged file in the volume rename journal")
        os.replace(path + SUFFIX, path)
    if files:
        fsync_dir(QUEUE)


def respond(names, done, message="", config=None):
    print(json.dumps({
        "names": names,
        "done": done,
        "message": message,
        "config": config or {},
    }))
    sys.exit(0)


if os.path.islink(QUEUE):
    raise ValueError("The NZBGet queue directory must not be a symbolic link")

if os.path.exists(JOURNAL):
    with open(JOURNAL) as f:
        journal = json.load(f)
    commit(journal["files"])
    if journal["names"] != REQUEST["known"]:
        respond(
            journal["names"], False, "Finished an interrupted volume rename", journal["config"]
        )
    os.remove(JOURNAL)
    fsync_dir(os.path.dirname(JOURNAL))

queue_files = list(candidates())
for name in queue_files:
    staged = os.path.join(QUEUE, name + SUFFIX)
    if os.path.lexists(staged):
        os.remove(staged)

if not RENAMES:
    respond(REQUEST["names"], True)

config = config_changes()
files = []
for name in queue_files:
    path = os.path.join(QUEUE, name)
    with open(path, "rb") as f:
        data = rewrite(f.read())
    if data is not None:
        stage(path, data)
        files.append(name)

if not files and not config:
    respond(REQUEST["names"], True)

# A missing staged file during replay must already have been installed.
if files:
    fsync_dir(QUEUE)
with open(JOURNAL + SUFFIX, "w") as out:
    json.dump({"names": REQUEST["names"], "files": files, "config": config}, out)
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
    + f" ({len(files)} diskstate files, {len(config)} settings)",
    config,
)
