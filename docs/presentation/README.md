# Presentation

`AI-Business-Toolkit.pptx`: 22 slides (problem, ideas-first flow, architecture, product walkthrough, industry themes, site assistant, limits, context and memory engineering, MCP,
campaigns and posters, self-hosted deploy, results, reliability, stack and cost, next steps).
Speaker notes are on every slide.

## Rebuild it

The deck is generated from one slide spec in `builder/build.js` with pptxgenjs. The same
spec also renders an HTML preview, which is used for visual checks where PowerPoint is not
installed.

```powershell
cd docs/presentation/builder
npm init -y; npm install pptxgenjs@3.12.0
node icons.js                      # needs playwright-core and Edge: renders the icon PNGs into preview/
$env:NODE_PATH = "$PWD\node_modules"
$env:SKILL_DIR = "<path to the pptx skill>"   # provides scripts/apply_theme.js
node build.js ..\AI-Business-Toolkit.pptx ..\screenshots preview
```

## Refresh the screenshots

`scripts/demo-video/screenshots.js` captures the app pages (run against a local server with
the demo account), and `scripts/demo-video/posters-export.js` exports a site's posters:

```powershell
node scripts/demo-video/screenshots.js docs/presentation/screenshots <websiteId>
node scripts/demo-video/posters-export.js https://ai-business-toolkit.onrender.com <websiteId> <outDir> 1
```

The audit, business-details and deploy images on slides 11 and 12 are crops of the full
screenshots (`c08-`, `c09-`, `c10-`).
