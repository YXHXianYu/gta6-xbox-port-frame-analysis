# GTA 6 (Xbox Series X / RAGE 9) Frame Analysis

Interactive Chinese rendering pipeline breakdown of **Grand Theft Auto VI (Xbox Series X v1.0.2.1 via VIctory-NVIDIA D3D12 compatibility layer)**, featuring:

- Explicit **5-point Caveats / Native Hardware Differences** disclosure
- Interactive **16-Stage FrameGraph** & floating pipeline navigator
- **50 interactive GPU texture figures** backed by **47 bit-exact Brotli-compressed native texture datasets** (channel split, HDR EV exposure, Log depth, per-pixel readout)
- **3 custom SVG architecture diagrams** (Full Frame Pipeline, Hybrid GI & 3-Pipeline Specular Reflections, Two-Tier Ocean & 32-Bin Volumetric Clouds)
- **86.47%–87.30%** Rockstar native shader name recovery from `shaders.rpf` (`SGD5`) + `dxc.exe` DXIL disassembly proofs

Live site: `https://yxhxianyu.github.io/gta6-xbox-port-frame-analysis/`
