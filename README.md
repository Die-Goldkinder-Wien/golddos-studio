# GoldDOS Studio — contract-backed editing and Engine preview

Studio edits ordinary local directories. With a trusted GoldDOS Engine installation it recognises runtime `manifest.json`, validates drafts using the installed Engine, and opens an isolated Engine preview. Opening a project creates nothing in the project. Git and AI are not required.

## Run

From this checkout, with **Node.js 22+ on Linux**, select an unpacked, trusted [GoldDOS Engine](https://github.com/philippklinz/golddos-engine) release containing `web/` and `dev/`. M1 was tested with commit `3f037d87c084214c4ad15f58db3a6a755f034780` (schema set `1.0.0`, Engine API `1.0`, preview protocol `1`). For a first run, copy the Engine's `web/content/` to a separate editable directory:

```sh
export GOLDDOS_ENGINE="/path/to/engine-release"
cp -R "$GOLDDOS_ENGINE/web/content" "/path/to/new Content Project"
node local/start.js "/path/to/new Content Project"
```

No dependency installation is needed for authoring. Without an Engine, non-project directories still have the plain text workspace:

```sh
node local/start.js "/path/to/Content Project"
```

Open the **full local URL** printed in the terminal. The directory argument is the access grant: select another project by stopping the service with Ctrl+C and starting it with another directory. The service listens only on `127.0.0.1`; its per-launch access key stays in the opening tab. Project files are delivered as JSON text, never served as HTML or scripts.

1. Browse to a file and edit the draft. Only **Save** writes it. Closing the tab discards unsaved work.
2. **Check disk**, returning to the tab, and saving detect external edits. A clean draft reloads; a dirty one keeps the original, disk and draft versions available for comparison.
3. Use **Reload from disk** to discard the draft, or edit the draft, accept the displayed disk version as its new base, then **Save**. Accepting a base alone writes nothing. A missing file is not recreated silently.

## Try the two-scene workflow

1. Select `scene:a` under **Definitions**, then **Edit selected definition**. Choose the `switch` instance, enter X/Y, and **Apply coordinates to draft**. This changes only the scene instance. The reusable location, stable IDs and original source remain intact. Raw JSON editing is available alongside the fields.
2. **Validate draft** runs the Engine's development preflight against an in-memory copy, including the unsaved edit. A diagnostic names its source file and JSON Pointer where the Engine supplies one. **Save** reruns validation and conflict checks before replacing the file. Unsupported required schemas/capabilities are inspection-only.
3. Choose the chapter/scene/profile and **Open Engine preview**. The tab uses the Engine's original `dev/` entry point, runtime and renderer. A revision appears as running only after a correlated Engine reply.
4. Save another change and choose **Refresh scene**. In protocol 1 a changed definition (even an object's X) can return `RESET_REQUIRED`. The old revision stays playable. Choose **Reset at entry profile** to activate the change. A localisation-only change can refresh in place. If the tab disappears, **Check preview status** or reopen it; a timeout reports the last *confirmed* revision.

**Rescan saved project** incorporates changes from other editors. Published snapshots contain only files declared by the manifest and asset registry (including locales and alternative media). The host supplies the computed revision in the *published* manifest; the editable manifest is never rewritten by publication. Missing development media can yield an Engine placeholder warning. Authoring metadata is not copied.

Snapshots are immutable for the service lifetime. M1 bounds them to 512 paths / 32 MiB per package, 16 MiB per media file, and 256 revisions / 128 MiB retained; hitting the limit refuses a new save before writing. Restart the host for a new session. Use one host per project. There is no production export in this milestone.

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

Integration tests also need the selected release and Playwright (test-only):

```sh
npm ci
npx playwright install chromium
npm run test:integration
```

`GOLDDOS_ENGINE` must be set for integration tests. They copy the release's actual two-scene fixture into disposable directories; they do not edit the installed Engine. Browser checks use two real tabs and inspect rendered pixels, active revisions, rejected refreshes, reset, disconnection and recovery. Set `PW_BROWSER=firefox` after installing Playwright's Firefox to run the same checks there.
