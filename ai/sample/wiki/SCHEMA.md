# Public Fixture Wiki Schema

## Domain

A synthetic Recompose architecture and planning slice used only by the public AI demo.

## Conventions

- Raw sources are immutable after ingestion and carry a body hash.
- Compiled pages use YAML frontmatter, `[[wikilinks]]`, provenance markers, and confidence signals.
- Contradictions remain explicit; synthesis may not silently choose a winner.
- Every page is listed in `index.md`.

## Types

- `concept` — durable architectural knowledge
- `query` — a filed decision context worth retaining

## Tag taxonomy

- `recompose`
- `decision`
- `architecture`
- `trust`
- `interface`
- `meeting`

## Retrieval boundary

The public query packet may retrieve at most four compiled pages, requires provenance, preserves contested markers, and denies unrestricted raw-corpus access.
