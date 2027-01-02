---
name: retina-continuity
description: Check Retina tracks or rendered video for jumps, holds, framing and continuity across cuts without loading a renderer.
---

# retina-continuity

Run from a [Retina](https://github.com/BenGFly/retina) checkout. See [AGENTS.md](https://github.com/BenGFly/retina/blob/main/AGENTS.md) for the canonical workflow and [Blood v0.0.30](https://github.com/anomalyco/blood/blob/v0.0.30/skills/blood/SKILL.md) for language guidance. Match the tag to package.blood if the checkout differs.

Use Node from the checkout. Copy the two JSON files from this skill’s examples directory if installed separately. The wheel should move ten pixels per frame. At frame 32 the original goes too far, then reverses.

```sh
d=skills/retina-continuity/examples
node herramientas/retina.mjs continuity tracks="$d/wheel.json"
node herramientas/retina.mjs continuity tracks="$d/fixed.json" before="$d/wheel.json"
```

Expect the findings to disappear after correcting x from 300 to 220. A successful exit means the analysis ran. Read total, omitted and findings, including neighbouring frames. For your own film, export projected subjects as in [Vela’s tracks](https://github.com/BenGFly/retina/blob/main/src/cortos/pistas_vela.blood). Keep IDs and frame numbering stable across revisions.

For an edit with FFmpeg and ffprobe available, use absolute paths for your clip and a fresh sheet. For MCP continuity, omit `out` and pass `"sheet": true` to request the contact sheet. MCP rejects output paths.

```sh
node herramientas/retina.mjs continuity video="$clip" frame=120 count=48 out="$sheet"
```

Inspect flagged pairs at normal speed. A lighting hint can point to an exposure change. Declare only intended cuts and holds. To match an eye across a cut, add `'cuts=[24]' 'matches=[["eye",24,40]]'` to a track run and review dx, dy and scaleChange. Report remaining frames and uncertainty. See [formats and limitations](https://github.com/BenGFly/retina/blob/main/docs/continuity.md).
