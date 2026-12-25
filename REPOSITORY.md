# REPOSITORY.md

Rules for this repository only. The general rules are in `AGENTS.md`.

## Website-specific contract

For site implementation or release decisions, follow [docs/CONCEPT.md](docs/CONCEPT.md).
For code structure and dependency direction, follow [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
The initial public UI is intentionally pure white (`#FFFFFF`) with no visible elements.
Only complete, stable features may become public; no placeholders or prerelease UI.

Repository exception: Full CI also runs on every push to `master` and `vX.Y.Z`
tags, through the privileged `publish.yml` (never on pull requests). A merge
creates a new revision, and the image may be published only from a
`site-image` artifact verified for that exact revision.

Repository exception: a successful `master` merge or approved `vX.Y.Z` tag
triggers push-only `publish.yml`, which calls read-only Full CI and attests an
immutable, path-scoped image. The PR workflow cannot publish. Infra verifies
the `publish.yml` signer and stages snapshots on `edge-dev-1` only after an
explicitly authorized manual dispatch or separately enabled scheduled delivery.
Publishing an image is not authorization to change DNS or public ingress.
Creation of release tags requires separate approval. This repository holds no
credential for infra; see `docs/VERSIONED-ARTIFACTS.md`.

<!-- © 2026 aiaiaiai · aiaiaiai.org -->
<!-- SPDX-License-Identifier: MPL-2.0 -->
