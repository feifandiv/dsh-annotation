# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project aims
to follow [Semantic Versioning](https://semver.org/).

## [2.7.0] - 2026-12-14

### Changed
- **Annotating no longer costs the page its interactions.** A document now
  loads as a blob document in the same opaque `sandbox="allow-scripts"` frame
  the builtin interactive preview uses, instead of `srcDoc`: the frame gets a
  real URL, so a page with a table of contents navigates its `#anchors` again.
  The bridge inside the frame adds a fallback — when a same-document jump did
  not happen (or the document fell back to `about:srcdoc`, where a click would
  reload it), it scrolls to the target itself and syncs `location.hash`. Only
  `<a href="#…">` clicks are considered; page clicks, buttons and the page's own
  scripts are untouched, and the opaque origin and script-only permission are
  unchanged.
- The prepared document is cached per source, so an unrelated re-render no
  longer replaces the object URL and drops the reader back to the top of a page
  they had just navigated. The URL is released when the document changes or the
  preview unmounts.
- **Pending annotations accumulate across documents.** A document annotation now
  records the conversation it was made in, so switching the sidebar to another
  file keeps the previous file's unsent annotations in the card: one "Send all"
  sends the whole batch, and its numbering covers every document of the
  conversation. Records written before this field existed still belong to the
  documents open at the time, so nothing old disappears. When a batch spans
  several files, the card names the file of each row.

## [2.6.4] - 2026-12-03

### Fixed
- Sending annotations now goes through the composer: the prompt is merged into
  the draft and the host's own send button is clicked, so composer attachments
  (images, files) ride along and the host keeps its queue/steer decision. The
  "Send all" button used to call `conversation.send` directly, which dropped
  attachments and always queued.
- The merge bridge waits for an in-flight attachment upload and for the send
  button to become usable. It never clicks the independent stop button, which
  shares the `_primary` class with the send button. Success is judged as a
  transition (draft cleared, or a plain composer entering a sending phase), so
  an in-flight steer is not mistaken for our own submission; a failed merge
  restores the original draft and a retry does not append the prompt twice.
- `Cmd/Ctrl+Enter` now sends all pending annotations even when focus is in the
  composer input and the draft is empty. With no pending annotations the gesture
  still falls through to the host (native steer), and the note editor's own keys
  are untouched.
- The note editor's "Close" and "Delete annotation" buttons now work: the dialog
  keeps its click shield but dispatches the two actions natively, so the host's
  delegated React handler is not needed. Esc, Enter and the scrim still close.

### Notes
- Thanks to @log-li for the reference implementations in #3, #4 and #5.
- 2.6.2 and 2.6.3 were reference builds in @log-li's fork; 2.6.4 is the
  upstream release that contains both changes.

## [2.6.1] - 2026-11-26

### Fixed
- A batch that mixed a question with an edit request could not be expressed:
  the per-send switch forced one posture on every note. The closing now judges
  each note by its own intent, so mixed batches work without a switch.

### Removed
- The 探讨 / 修改 switch on the pending-annotations card. The card is back to
  "N notes + Send all"; the note itself carries the intent — a question is
  answered, a problem or a requested change is edited.

## [2.6.0] - 2026-11-26

### Added
- A per-send 探讨 / 修改 (Discuss / Edit) switch on the pending-annotations
  card. The choice is remembered and is applied to the closing wording of the
  message that will be sent.
- `annoBuildAgentPrompt` takes `mode: 'discuss' | 'edit'`; the Chinese and
  English prompt copy lives in `src/strings.js` with the other UI strings.

### Changed
- The default closing now asks for answers: the agent answers each note and
  edits the referenced file only when a note explicitly asks for an edit. The
  previous "process or edit" closing is still available through 修改 / Edit.

## [2.5.1] - 2026-11-26

### Fixed
- Pending annotations are sent in creation order (contributed by @log-li).

## [2.5.0] - 2026-11-13

### Removed
- The sidebar footer "Annotations" entry and the right-sidebar annotation list
  tab are gone. The list repeated what the page already shows through highlights
  and numbered dots, and it was not used in practice.

### Changed
- A sent batch is now cleared from storage and the page immediately, for every
  source (chat and documents), not only document previews. The message to the
  agent carries each quote and note, so no local backup is kept; stale sent
  annotations are also pruned on load.
- Numbering now covers only what is visible — chat annotations of the active
  session plus annotations in the documents currently open. Annotations of other
  sessions, unopened documents and sent rows take no number, so a single new
  annotation starts at 01 and every send resets the sequence.
- Editing and deleting a single annotation now happens only from its numbered
  dot (composer card rows keep their jump/delete controls for unsent items).

## [2.4.0] - 2026-11-13

### Added
- HTML page previews in the right sidebar are annotatable. The plugin registers
  an external `.html`/`.htm` document implementation that outranks the builtin
  one and runs the page in the same opaque-origin sandbox, plus a small bridge
  inside the frame. Selecting text, painting highlights, numbered pins, jump,
  edit and send all work as they do for Markdown and PDFs.
- Relative classic scripts and stylesheets are inlined as data URLs under the
  document's own session authority, so a local report keeps its styling.
- The builtin HTML preview stays selectable in the preview's implementation
  menu; switching to it returns to the unannotated, script-isolated view.

### Notes
- The annotatable renderer is only registered while the host's developer tools
  (interactive HTML preview) are enabled. With them off the static, sanitized
  preview remains in force and HTML annotation is unavailable.
- Images referenced relatively, module scripts and dynamic fetches are not
  packed; the frame has no same-origin access to the parent, so they behave as
  they do in the builtin interactive preview.

## [2.3.0] - 2026-11-09

### Fixed
- The annotation list tab now opens reliably after an app restart. The
  sidebar services are declared as injected dependencies instead of being
  looked up during a startup race, and `openTab` retries registration once
  before reporting failure.
- Sent document annotations are transient: they are removed shortly after the
  batch is sent, and stale sent document annotations are pruned on plugin load.
  PDF/document highlights therefore do not survive into a later modification
  round.

## [2.2.3] - 2026-11-08

### Changed
- Removed the temporary on-screen composer diagnostic HUD and debug toasts.
- The composer merge covers both gestures: a click on the host send button and
  Enter in the composer, while the composer has text and annotations are
  pending.

## [2.2.2] - 2026-11-08

### Added
- Sending from the composer now carries pending annotations with the typed
  message. When the composer already has text and annotations are pending, the
  host's send gesture is intercepted once: the typed text and the annotation
  batch are merged into one message, attachments included, and the annotations
  are marked sent. With an empty composer the send button is untouched.

## [2.2.1] - 2026-11-08

### Fixed
- Focusing the annotation comment box collapsed the document selection, so
  Cmd/Ctrl+C copied nothing. With no text selected inside the comment box, the
  copy shortcut (or Edit → Copy) now copies the annotated passage; selecting
  part of the note still uses the normal copy behaviour.

## [2.2.0] - 2026-11-08

### Added
- Lifecycle cleanup. Chat annotations of deleted sessions are pruned
  automatically once the client session index is stable (retries at startup and
  again whenever the list is opened); archived sessions keep their annotations
  because they can still be reopened.
- A "清理" menu in the sidebar list header: clean sent annotations and clean
  annotations from other sessions, each showing its count.
- The auto-prune waits for two identical session counts, so a partially loaded
  sidebar cannot be mistaken for deleted sessions.

## [2.1.0] - 2026-11-08

### Changed
- The annotation list now opens as a native right-sidebar tab, so reviewing
  annotations docks beside the conversation instead of covering it. The
  centered modal is gone; the sidebar-foot "标注" entry opens or focuses the tab.
- Numbers are back: pins, composer-card rows and sidebar rows share one
  creation-order numbering (1..N), so a highlighted place and its list row
  always match.
- The sidebar-foot badge counts what the list shows (active-session chat plus
  document annotations) instead of every annotation in storage, including stale
  ones from older sessions.

### Fixed
- The comment box no longer disappears while typing. Scroll and resize no
  longer dismiss it, and Enter used to commit an IME composition (Chinese
  input) no longer confirms the annotation.

## [2.0.0] - 2026-11-08

### Changed
- Simplification pass. The plugin now does one job: select text → comment → send.
- `Enter` confirms an annotation and collects it into an aggregated "N notes"
  card above the composer instead of pasting annotation text into the input.
  Clicking the card expands every quoted passage and its note. `Cmd/Ctrl+Enter`
  confirms and sends the whole pending batch to the AI in one message. The
  shortcut also works outside the comment box while no input is focused.
- One highlight color only: the color picker is gone from the comment box and
  the edit dialog. Existing colored annotations still render.
- Numbered pins became small dot markers.
- The top pending bar was removed; the composer card shows the pending count.

### Removed
- Color selection UI.
- Copy-Markdown and export-JSON actions, plus the panel footer.
- Composer fallback delivery (draft insertion + submit); sending now uses the
  scoped conversation service only and reports a clear failure when unavailable.

## [1.3.0] - 2026-11-08

### Changed
- `Enter` now puts the annotated excerpt and its note into the conversation
  input instead of only saving it, so several annotations can be collected in
  the composer, reviewed, and extended with an instruction. `Cmd/Ctrl+Enter`
  keeps sending the whole pending batch to the agent. After a successful batch
  send, the blocks this plugin added to the composer are removed so the same
  annotations cannot be sent twice.
- Removed the global Enter-to-send shortcut while reading: Enter is no longer a
  send gesture outside the annotation input.

## [1.2.1] - 2026-10-26

### Fixed
- The inline comment box no longer flashes and closes when its input steals
  focus: a selection collapse caused by focusing the input is no longer treated
  as "annotation cancelled". Real outside clicks still dismiss it.

## [1.2.0] - 2026-10-26

### Changed
- Selecting text now opens the comment input directly; choosing a color first is
  no longer required. The color defaults to the last used one (yellow initially).
- `Enter` saves and closes the annotation without sending; `Cmd/Ctrl+Enter`
  saves and sends the whole pending batch. `Shift+Enter` inserts a newline.
- The annotation manager is a centered dialog instead of an anchored popover,
  so it can no longer land at the window's top-left corner.

### Added
- Inline numbered pins next to each annotation (hover for the note, click to
  edit), with sent annotations visually dimmed.

## [1.1.0] - 2026-10-26

### Added
- Send annotations to the agent as one user message, quoting each annotated
  passage, its location (conversation reply or document path) and the note.
- Pending batch model: annotations become pending when created or edited, and are
  marked sent after a successful send.
- Primary delivery through the scoped conversation service, with a composer
  fallback (`setDraft` + `submit`) when that face is unavailable.
- Composer bridge entry in `conversation.composer.dock`.

## [1.0.6] - 2026-10-26

### Fixed
- Note input became unusable when the editor was anchored near the selection:
  the editor is now a centered modal with event shielding and automatic focus.

## [1.0.5] - 2026-10-26

### Added
- Optional compatibility switch to hide a third-party sidebar's own
  "add to conversation" selection button
  (`__dshAnnotation.hideForeignSelectionPopup(true)`).

### Changed
- On document surfaces the annotation toolbar is placed below the selection to
  avoid overlapping third-party selection actions.

## [1.0.4] - 2026-10-26

### Changed
- On-disk diagnostics became opt-in (`enableDiagnostics()`), off by default.
- Cross-session document matching now only uses absolute paths; relative paths
  stay scoped to their resource address.

## [1.0.3] - 2026-10-26

### Added
- Support for document previews rendered by third-party sidebars inside the
  host's native right-sidebar tab body (`[data-sidebar-right-tab]`), resolving
  the document identity through `ctx.sidebarRight.tabsIn()`.

### Fixed
- Selection capture retries through window-level listeners, `mouseup` fallback
  and a settled-selection fallback, so release events swallowed by the app no
  longer lose the selection.

## [1.0.2] - 2026-10-26

### Fixed
- Document anchor extraction falls back to unfiltered text and then to the raw
  selection text, instead of losing annotations hidden by visibility filters.

## [1.0.1] - 2026-10-25

### Fixed
- Initial capture/anchor path and the highlight color declarations.

## [1.0.0] - 2026-10-25

### Added
- Inline highlights and notes for assistant replies and native sidebar document
  previews (Markdown, text, code, PDF text layer).
- CSS Custom Highlight painting, quote-based re-anchoring, local persistence,
  manager panel, Markdown/JSON export, and a `sidebar.footer.action` entry.
