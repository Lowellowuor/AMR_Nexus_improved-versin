# Image Credits & Provenance

All raster photography on `/welcome` is self-hosted under `public/images/` in responsive WebP (`480`, `768`, `1280` widths) with progressive JPEG fallbacks. Original generation artifacts were converted and removed from the build bundle.

| ID | Files (`public/images/`) | Subject | Dimensions / Ratio | Source & Provenance | Alt Text |
| --- | --- | --- | --- | --- | --- |
| `H1` | `hero-lab-{480,768,1280}.webp`, `hero-lab-{480,768,1280}.jpg` | Kenyan laboratory scientist examining agar culture plates at a microbiology bench (no identifiable face) | 16:9 (`1280x720`) | AI Studio generated documentary asset (`generate_image`, same-origin static build) | Laboratory scientist examining culture plates in a Kenyan laboratory. |
| `H3` | Inline SVG (`HowItWorksSection.tsx`) | Four-step workflow diagram (Submit → Predict & explain → Alert & confirm → Report) | 3:1 vector | Custom vector illustration styled with AMR Nexus CSS variables | Four steps: submit, predict and explain, alert and confirm, report. |
| `P1` | `pillar-human-{480,768,1280}.webp`, `pillar-human-768.jpg` | Gloved hands preparing clinical specimen vials at a Kenyan laboratory bench | 4:3 (`768x576`) | AI Studio generated documentary asset (`generate_image`, same-origin static build) | Health worker preparing a specimen in a Kenyan clinic. |
| `P2` | `pillar-animal-{480,768,1280}.webp`, `pillar-animal-768.jpg` | Veterinary officer inspecting dairy cattle on a Kenyan highland pasture | 4:3 (`768x576`) | AI Studio generated documentary asset (`generate_image`, same-origin static build) | Veterinary officer examining cattle on a Kenyan farm. |
| `P3` | `pillar-environment-{480,768,1280}.webp`, `pillar-environment-768.jpg` | Environmental technician hands collecting a sterile river water sample | 4:3 (`768x576`) | AI Studio generated documentary asset (`generate_image`, same-origin static build) | Technician collecting a water sample from a river. |
| `O1` | `og-share.jpg` | Open Graph & Twitter social share image (Kenyan microbiology laboratory bench) | `1200x630` | AI Studio generated documentary asset (`generate_image`, cropped to 1200x630) | AMR Nexus: one view of antimicrobial resistance across Kenya. |
| `F1` | `public/favicon.svg` | Teal shield checkmark emblem | Square (`64x64` SVG) | Custom SVG brand mark in `--accent-teal` (`#0d9488`) | Decorative (`alt=""` when embedded) |

## Replacing Images with Ministry Photography

Drop replacement images matching the exact filenames in `public/images/` (or place originals in `public/images/source/` and regenerate WebP/JPEG derivatives) without changing component code.
