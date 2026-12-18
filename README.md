# Slicer

Browser-based FDM print preparation workspace. The initial UI supports STL preview and per-job print settings.

## Stack
- Vite
- Three.js STL preview
- Vercel static deployment
- Cross-origin isolation headers for a future pthread-enabled WebAssembly engine

## Important status
The OrcaWasm engine is NOT yet bundled or initialized. The UI deliberately does not report estimated filament usage, print time, or quote totals. Those values must come from a successfully completed real slice.

## Next integration
1. Pin a tested OrcaWasm release (slicer-mt.js and matching .wasm from the same release tag).
2. Bundle the matching API 0.7.0 TypeScript binding and profile configuration.
3. Load and validate the Bambu Lab P2S printer/nozzle/filament presets.
4. Implement real project initialization, slicing, progress, statistics, and G-code export.
5. Test against known STL files and compare mass/time against OrcaSlicer desktop.

## Development
npm install
npm run dev
npm run build
