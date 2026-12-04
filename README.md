# GoldDOS Studio — local content production

Studio edits ordinary local directories. With a trusted GoldDOS Engine installation it recognises runtime `manifest.json`, validates drafts using the installed Engine, and opens an isolated Engine preview. Opening a project creates nothing in the project. Git and AI are not required.

## Run

From this checkout, with **Node.js 22+ on Linux**, select an unpacked, trusted [GoldDOS Engine](https://github.com/philippklinz/golddos-engine) release containing `web/` and `dev/`. Studio M2 supports published schema sets `1.0.0` and `1.1.0`, Engine API `1.0`/`1.1` and preview protocol `1`. Starting with Engine commit `1d34c5f`, the bundled M0 two-scene fixture is at `web/content-test/` and M1 Waystation is at `web/content-test/adventure/`. The production Engine still loads independently managed game content from `web/content/`.

```sh
npm ci
export GOLDDOS_ENGINE="/path/to/engine-release"
export GOLDDOS_EXPORT_DIR="/path/to/existing/export-directory"
# For Waystation, copy "$GOLDDOS_ENGINE/web/content-test/adventure" instead.
cp -R "$GOLDDOS_ENGINE/web/content-test" "/path/to/new Content Project"
node local/start.js "/path/to/new Content Project"
```

`sharp` decodes images locally and `saxes` checks passive SVG before decode. Playwright is test-only (`npm ci --omit=dev` suffices to run Studio). Without an Engine, non-project directories still have the plain text workspace:

```sh
node local/start.js "/path/to/Content Project"
```

Open the **full launch URL** printed in the terminal, including the `#` access key. Select another project by stopping the service with Ctrl+C and starting it with another directory.

### Local or LAN access

`GOLDDOS_HOST` selects the local IP address or hostname to bind. It defaults to `127.0.0.1` (this machine only). `GOLDDOS_PORT` selects the TCP port; leaving it unset or specifying `0` lets the OS pick a free port. Startup reports the actual listening address, port and a browser link.

```sh
# Local, fixed port
GOLDDOS_HOST=127.0.0.1 GOLDDOS_PORT=3000 node local/start.js "/path/to/Content Project"
# LAN, all IPv4 interfaces (or use the server's own LAN IP for just that interface)
GOLDDOS_HOST=0.0.0.0 GOLDDOS_PORT=3000 node local/start.js "/path/to/Content Project"
```

In LAN mode, share the launch link privately with the team. Clients use the server's reachable IP or machine hostname, for example `http://192.168.1.20:3000/#<access-key>`. `0.0.0.0` is the bind address; it is not the address to send to teammates. For a DNS alias, bind using that hostname. Keep Studio and its preview on the same origin.

Plain HTTP works directly on a trusted LAN; HTTPS or a reverse proxy is optional. Anyone with the launch key can edit the selected project, and HTTP does not encrypt that key in transit.

1. Browse to a file and edit the draft. Only **Save** writes it. Closing the tab discards unsaved work.
2. **Check disk**, returning to the tab, and saving detect external edits. A clean draft reloads; a dirty one keeps the original, disk and draft versions available for comparison.
3. Use **Reload from disk** to discard the draft, or edit the draft, accept the displayed disk version as its new base, then **Save**. Accepting a base alone writes nothing. A missing file is not recreated silently.

## Try the two-scene workflow

1. Select `scene:a` under **Definitions**, then **Edit selected definition**. Choose the `switch` instance, enter X/Y, and **Apply coordinates to draft**. This changes only the scene instance. The reusable location, stable IDs and original source remain intact. Raw JSON editing is available alongside the fields.
2. **Validate draft** runs the Engine's development preflight against a private candidate snapshot, including the unsaved edit. A diagnostic names its source file and JSON Pointer where the Engine supplies one. **Save** reruns validation and conflict checks before replacing the file. Unsupported required schemas/capabilities are inspection-only.
3. Choose the chapter/scene/profile and **Open Engine preview**. The tab uses the Engine's original `dev/` entry point, runtime and renderer. A revision appears as running only after a correlated Engine reply.
4. Save another change and choose **Refresh scene**. In protocol 1 a changed definition (even an object's X) can return `RESET_REQUIRED`. The old revision stays playable. Choose **Reset at entry profile** to activate the change. A localisation-only change can refresh in place. If the tab disappears, **Check preview status** or reopen it; a timeout reports the last *confirmed* revision.

**Rescan saved project** incorporates changes from other editors. Published snapshots contain only files declared by the manifest and asset registry (including locales and alternative media). The host supplies the computed revision in the *published* manifest; the editable manifest is never rewritten by publication. Missing development media can yield an Engine placeholder warning. Authoring metadata is not copied.

## Artwork, editing and export

- **Assets and production** follows the selected scene or chapter. Change the scope to see the whole project. Each logical ID appears once; the usage list always shows *all* affected scenes, including uses through shared locations and 1.1 scenery layers. Uses come from formal reference fields, never filename matching. Both current contracts require every used image. Unreferenced registrations are distinct from optional resources (the contracts define none).
- **Import into selected asset** first needs an explicit local file. Replace one selected variant (retains its language), or add a new neutral/localised variant. The image is validated, installed beside the registry under a content-hash filename, and then the registry is safely switched. Prior media and prior preview revisions remain intact. Failure or interruption can leave an unused `art-<hash>.*` file; it is safe to retry. Existing unrelated files are never overwritten.
- **Save production notes** writes names, status and notes in `.golddos-asset-notes.json`. Notes follow the ID; review status is bound to the exact variant assignment. Changing bytes or mappings makes it unreviewed. Corrupt notes can be repaired externally without altering gameplay data.
- **Definition properties** edits scalar values and typed references in the same JSON draft. Schema 1.1 includes speakers, dialogue nodes, choice links, event steps/parameters, layer and HUD fields. Stable IDs are not editable in this form. Use raw JSON to add/remove structure, then validate with the Engine. There is no separate dialogue graph or sequence simulator.
- **Validate and export** requires `GOLDDOS_EXPORT_DIR` outside the source project and an explicit new release folder name in Studio. The selected saved revision is immutable even if a draft or the source changes. The host checks production validation for all declared languages, decodes all declared image variants, verifies copied hashes/relative paths, and repeats Engine validation on the staged output. `<export directory>/<release>/content/` can be placed beside the compatible Engine's production entry point and served over static HTTP. Existing releases are never replaced. Export does not deploy.

Artwork is streamed to a private per-session disk store and deduplicated by SHA-256. Set `TMPDIR` to a local filesystem with enough free space for larger projects. Limits: 256 MiB per image; 1 GiB / 8192 paths per package; 2 GiB of unique stored bytes and 256 issued revisions per session. JSON text remains capped at 1 MiB per document / 32 MiB total. Restart to release old revisions. A hard shutdown may leave a private `golddos-blobs-*` temp directory. Current import/export accepts still PNG, JPEG, WebP, GIF and passive geometric SVG (SVG ≤8 MiB; images ≤64 megapixels). Audio, animation, 3D and active/external SVG are outside the current workflow.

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
npx playwright install chromium firefox webkit
npm run test:integration
```

Set `GOLDDOS_ENGINE` to Engine M1 for the complete suite. Tests copy both official fixtures into disposable directories. `PW_BROWSER=firefox` or `PW_BROWSER=webkit` selects the same browser workflows on those engines. They inspect rendered pixels, active revisions, rejected refreshes, reset, disconnection, asset replacement and the exported dialogue package running with Studio closed.

The tests do not need a production `web/content/` directory. Only for a pre-migration Engine release with the original bundled fixtures (e.g. `6d27355`), run `GOLDDOS_TEST_FIXTURES="$GOLDDOS_ENGINE/web/content" npm run test:integration`.
