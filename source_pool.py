"""Process-local, bounded immutable source reuse. No user paths or durable tokens."""
import os
import re
import stat
import threading
import time
import uuid
from pathlib import Path
from dataclasses import dataclass

TOKEN = re.compile(r'[a-f0-9]{32}\Z')
MISSING = 'SOURCE_CACHE_MISS'

def regular(p):
    s = p.lstat()
    if not stat.S_ISREG(s.st_mode) or getattr(s, 'st_file_attributes', 0) & 0x400:
        raise OSError('Unsafe source cache path')
    return s

def fingerprint(s):
    return s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns

@dataclass
class Entry:
    path: Path
    owner: str
    digest: str
    stamp: tuple
    used: float
    legacy: str | None

class SourcePool:
    def __init__(self, root, *, ttl=45*60, max_bytes=12*1024**3, max_entries=8, clock=time.monotonic):
        self.root = Path(root)
        self.ttl, self.max_bytes, self.max_entries, self.clock = ttl, max_bytes, max_entries, clock
        self.lock = threading.RLock()
        self.entries = {}
        self.aliases = {}
        self.hits = self.misses = self.saved_bytes = 0
        self.available = True
        try:
            self.root.mkdir(exist_ok=True, mode=0o700)
            self._safe_root()
            # Only remove files produced by this feature; never follow links.
            for p in self.root.iterdir():
                if TOKEN.fullmatch(p.name):
                    try:
                        regular(p)
                        p.unlink()
                    except OSError:
                        self.available = False
        except OSError:
            self.available = False

    def _safe_root(self):
        s = self.root.lstat()
        if not stat.S_ISDIR(s.st_mode) or getattr(s, 'st_file_attributes', 0) & 0x400:
            raise OSError('Unsafe source cache directory')

    def _drop(self, key):
        entry = self.entries[key]
        try:
            self._safe_root()
            entry.path.unlink(missing_ok=True)
        except OSError:
            return False
        self.entries.pop(key)
        if entry.legacy is not None:
            self.aliases.pop((entry.owner, entry.legacy), None)
        return True

    def _prune(self):
        now = self.clock()
        for key, entry in list(self.entries.items()):
            try:
                self._safe_root()
                expired = now-entry.used >= self.ttl or fingerprint(regular(entry.path)) != entry.stamp
            except OSError:
                expired = True
            if expired:
                self._drop(key)

    def prune(self):
        with self.lock:
            self._prune()

    def publish(self, path, owner, digest, legacy=None):
        """Hardlink a flushed, immutable input; unavailable cache never blocks upload."""
        with self.lock:
            self._prune()
            try:
                if not self.available:
                    return None
                self._safe_root()
                stamp = fingerprint(regular(path))
                size = stamp[2]
                if not 0 < size <= self.max_bytes or not self.max_entries:
                    return None
                if legacy is not None:
                    k = self.aliases.get((owner, legacy))
                    if k:
                        e = self.entries[k]
                        if e.digest == digest and e.stamp[2] == size:
                            e.used = self.clock()
                            return k
                        if not self._drop(k):
                            return None
                while len(self.entries) >= self.max_entries or sum(e.stamp[2] for e in self.entries.values())+size > self.max_bytes:
                    if not self._drop(min(self.entries, key=lambda k:self.entries[k].used)):
                        return None
                token = uuid.uuid4().hex
                target = self.root/token
                os.link(path, target)
                self.entries[token] = Entry(target, owner, digest, stamp, self.clock(), legacy)
                if legacy is not None:
                    self.aliases[(owner, legacy)] = token
                return token
            except OSError:
                return None

    def pin(self, token, owner, dest, *, legacy=False):
        """Pin before queue claim. A separate hardlink survives eviction and clear."""
        with self.lock:
            self._prune()
            key = self.aliases.get((owner, token)) if legacy else token
            e = self.entries.get(key) if isinstance(key, str) else None
            if not e or e.owner != owner or (e.legacy is not None) != legacy:
                self.misses += 1
                return None
            try:
                self._safe_root()
                if fingerprint(regular(e.path)) != e.stamp:
                    raise OSError('Source changed')
                os.link(e.path, dest)
            except OSError:
                self.misses += 1
                return None
            e.used = self.clock()
            self.hits += 1
            self.saved_bytes += e.stamp[2]
            return e.digest, e.stamp[2]

    def release_legacy(self, owner, key):
        with self.lock:
            k = self.aliases.get((owner, key))
            if k:
                self._drop(k)

    def clear(self):
        with self.lock:
            removed = sum(self._drop(k) for k in list(self.entries))
            return {'removed': removed, 'failed': len(self.entries)}

    def status(self):
        with self.lock:
            self._prune()
            return {'available': self.available, 'entries': len(self.entries), 'bytes': sum(e.stamp[2] for e in self.entries.values()),
                    'limit_bytes': self.max_bytes, 'max_entries': self.max_entries, 'ttl_seconds': self.ttl,
                    'hits': self.hits, 'misses': self.misses, 'saved_bytes': self.saved_bytes}
