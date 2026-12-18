# Engineering decisions

## December 18, 2026

- The supplied design prototype in `reference/rainprint_ref.c` is preserved byte for byte. Anthropic Claude wrote it during the design phase. It provides an independent execution target for the TypeScript and WebGL ports.
- Raw downloads, project-local tools, submission media and work notes stay outside the public Git history. Processed inputs and machine-readable results travel with the source.
