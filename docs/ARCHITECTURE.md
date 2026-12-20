# aiaiaiai.org architecture

**Status:** agreed direction, 19 December 2026. Describes the target structure
and how current code maps to it. Files are not moved by this document; the code
converges on it change by change.

## 1. Choice

The site follows **clean architecture**: one dependency rule and a few rings.
It deliberately does **not** adopt a hexagonal, multi-module structure.

- Clean and hexagonal share the same core rule: dependencies point inward, and
  the outside world is reached only through interfaces the inner code owns.
- A modular hexagon pays off where there are many external systems to swap and
  many bounded contexts. That is Prism. The site has one domain (the Star
  Awakening runtime stages) and one real external dependency (the future model
  runtime), which already sits behind a port (`RuntimeStageSource`).
- Adding modules, bounded contexts or VIPER on top of that would be ceremony
  without benefit. Revisit this choice only when the site gains a second
  independent domain, not when it gains a second adapter.

## 2. Dependency rule

Source code depends only on rings closer to the centre. Inner rings never
import DOM, Three.js, Astro, `fetch`, storage APIs, timers tied to display or
provider SDKs. They see the outside world only through ports they define.

```
composition root  →  adapters  →  application  →  domain
   (wires)            (edges)      (view-models)    (rules)
```

## 3. Rings

### Domain

Pure rules and state transitions, deterministic and testable in Node without a
browser.

- Runtime stages, their order and their invariants: a stage changes only on
  runtime evidence; study never completes; failures are never masked.
- Owns the **runtime state**.
- Defines driven ports for systems the domain needs evidence from, such as
  `RuntimeStageSource`.

### Application (presentation logic)

Decides _what_ the user should see and _when_, from domain snapshots, without
touching the DOM. This is where a light MVVM fits: a view-model is a pure
function of domain snapshots plus presentation state.

- Owns the **presentation state**: which rows are visible, the label shown for
  each stage (`downloaded`, `initialized`), which stage names stay internal
  (`awakening`), what the status message says, how failures are surfaced.
- Use cases such as "activate the star" and "the runtime failed" live here, so
  every adapter reports failures the same way.
- Timers here may only schedule presentation (for example the hold before a
  completed row leaves). They never advance runtime state.

### Adapters

Translate between the inner rings and real technologies. Each adapter knows one
technology and nothing about the others.

- **Driving** (input into the application): DOM pointer, touch, keyboard and
  wheel input; visibility and media-query changes.
- **Driven** (output or external systems): Three.js scene rendering; the DOM
  view of the status history; the model runtime adapter (when one is chosen);
  local storage (when it exists); Prism Hub (when the site talks to it).
- Own the **animation state** and **scroll state**: springs, frame loops,
  scroll position. These never feed back into runtime or presentation state.

### Composition root

Creates the domain, application and adapters and connects them. It contains no
rules and no presentation decisions. For the browser this is the mount entry
called from an Astro page; Astro pages themselves are markup and a call into
the root.

## 4. Current code map

| File                                  | Ring today                           | Note                                                                                                      |
| ------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `src/star-awakening/stages.ts`        | Domain + port                        | `StageTimeline`, `StageEvent`, `RuntimeStageSource`. Already in place.                                    |
| `src/star-awakening/motion.ts`        | Adapter support (animation state)    | Pure spring and pose maths. Pure, but it describes motion, not runtime rules.                             |
| `src/star-awakening/scene.ts`         | Driven adapter                       | Three.js rendering of snapshots.                                                                          |
| `src/star-awakening/mount.ts`         | Composition root + application + DOM | **Known debt.** Wiring, activation, failure handling, status text and DOM input are mixed in one closure. |
| `src/star-awakening/history.ts` (#19) | DOM adapter + presentation decisions | Labels and hidden-stage rules belong in the application ring; scroll and spring stay in the adapter.      |
| `src/star-awakening/beta.ts`          | Composition root                     | Wires the local model adapter, the scene and cache removal for /beta/.                                    |
| `src/star-awakening/local-model.ts`   | Driven adapter                       | WebLLM runtime behind `RuntimeStageSource`; rejects `start()` with the port's `UnsupportedDevice`.        |
| `src/pages/*.astro`                   | Markup + call into composition root  | Correct as is.                                                                                            |

The `mount.ts` mix is the concrete reason for this document: failure handling
inside a DOM event handler is how the history can freeze on a stage that is no
longer observed. Moving activation and failure handling into the application
ring removes that class of bug.

## 5. Rules for changes

- **A port only where a real external system exists.** Do not create an
  interface for something with one implementation and no external boundary.
- **New external system = new adapter behind a port owned by an inner ring.**
  Describe the design in one paragraph and get it agreed before writing code
  that joins two systems.
- **No client knowledge.** Shared code does not name clients. Clients register
  their data through the platform they belong to; adding a client must not
  require changing this site's code or deployment.
- **No new secrets by default.** Prefer derivation from existing keys,
  signatures or stored data; a new secret is added only when no secret-free
  path exists, and the PR says so explicitly.
- **Tests follow the rings.** Domain and application: Node unit tests, no DOM.
  Adapters: focused tests of their own technology. Composition: Playwright
  checks of the real page.
- **Incremental convergence.** No mass move or rename. Each change that touches
  a mixed file moves the part it changes to its ring.

## 6. Target layout

Adopted gradually, when a change gives a reason to move a file:

```
src/
  core/
    domain/        stage rules, ports
    application/   use cases, view-models
  adapters/
    dom/           input, status history view
    scene/         Three.js
    runtime/       model runtime adapter (future)
  pages/           Astro markup, calls the composition root
```

## 7. Prism

Prism keeps its own hexagonal, modular architecture. When the site connects to
Prism, the site sees it as **one driven adapter behind one port**, through the
published Prism Hub contract. Prism's internal modules, products and clients do
not leak into the site, and the site's core never imports Prism-specific
semantics.

## 8. Out of scope

- Choosing a model runtime, storage mechanism or backend.
- Introducing a backend. The site is static today; if a backend appears it
  follows the same rings, with HTTP handlers as driving adapters.
- Moving existing files as part of this document.
