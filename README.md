# GoldDOS Studio — M0 workspace

Open an ordinary directory, browse its files and explicitly save edits to an existing text file. Opening a project creates nothing in it. There are no package dependencies, Engine schemas, Git or AI prerequisites.

## Run

From this checkout, with **Node.js 22+ on Linux**:

```sh
node local/start.js "/path/to/Content Project"
```

Open the **full local URL** printed in the terminal. The directory argument is the access grant: select another project by stopping the service with Ctrl+C and starting it with another directory. The service listens only on `127.0.0.1`; its per-launch access key stays in the opening tab. Project files are delivered as JSON text, never served as HTML or scripts.

1. Browse to a file and edit the draft. Only **Save** writes it. Closing the tab discards unsaved work.
2. **Check disk**, returning to the tab, and saving detect external edits. A clean draft reloads; a dirty one keeps the original, disk and draft versions available for comparison.
3. Use **Reload from disk** to discard the draft, or edit the draft, accept the displayed disk version as its new base, then **Save**. Accepting a base alone writes nothing. A missing file is not recreated silently.

## Save guarantees and limits

- M0 edits existing, non-hidden, regular UTF-8 text files up to 1 MiB. It preserves a UTF-8 BOM, consistent line endings and the presence or absence of a final newline unless edited. It rejects mixed line endings, unsupported binary data, hidden paths, traversal, symbolic links and multiply-linked files.
- The service pins the chosen root and walks child directories by descriptor without following links. The M0 host needs descriptor-relative access (`/proc/self/fd` on Linux); project files themselves use no host-specific metadata.
- A draft's base revision is a SHA-256 digest of the bytes read. Studio serialises its saves, requires write permission on the source, stages an exclusive sibling temporary file, preserves owner/group and ordinary permission bits, and flushes the file. It rechecks directory identity and disk content immediately before atomic replacement, then flushes the directory. A directory-flush failure after replacement is reported as a durability warning rather than a failed write.
- A conflict or failed replacement leaves the original and the in-memory draft intact. A hard shutdown before replacement may leave a hidden `.golddos-*.tmp` sibling; it is not an authoritative document. M0 targets local filesystems with POSIX rename semantics and ordinary permissions, not network shares or custom ACL/extended-attribute preservation.
- Use one Studio service per project. Revision checking is optimistic: POSIX rename has no compare-and-swap against a content digest. An independent process writing in the final check-to-rename interval cannot be excluded. There is no background watcher, persistent draft recovery, or cross-process locking.

## Verify

```sh
node --test
```

Tests use disposable ordinary directories, including conflicting writes, denied permissions, interrupted replacement, boundary checks, browser draft state and the loopback HTTP API.
