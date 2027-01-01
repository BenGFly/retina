---
name: retina-scene
description: Author Retina films in Blood, tune lighting and materials in a live session, or measure noise and flicker.
---

# retina-scene

Run from a [Retina](https://github.com/BenGFly/retina) checkout. See [AGENTS.md](https://github.com/BenGFly/retina/blob/main/AGENTS.md) for the canonical workflow and [Blood v0.0.23](https://github.com/anomalyco/blood/blob/v0.0.23/skills/blood/SKILL.md) for language guidance. Match the tag to package.blood if the checkout differs.

Start from [Vela](https://github.com/BenGFly/retina/blob/main/src/cortos/vela.blood) for a character or [Feria](https://github.com/BenGFly/retina/blob/main/src/cortos/feria.blood) for multiple shots. For a new film copy the closest example into src/cortos, give it a unique namespace and build its main. Pair each motor.Render.nuevo with defer r.cierra() immediately. Keep the film source with the project.

## Try one change

On Linux with Blood and Node, choose an unused session name and fresh output paths. Stop on any unsuccessful JSON reply and close your own session on exit.

```sh
mkdir -p salida
blood build cortos.vela.main --release -o salida/vela
r() { node herramientas/retina.mjs "$@" session=velatest; }
r open vela width=96 exe=salida/vela --cpu
```

Check the JSON before continuing. If `already_open` is true, leave that session untouched, choose another name and repeat the open step. Only edit or close a session you started.

```sh
r list
r look material=wax
r render frame=130 out=salida/base.png
r set grade.exposure=0.5
r render frame=130 full=true out=salida/after.png
r strip frame=130 count=3 out=salida/strip.png
r undo
r close
```

On Vulkan, build shaders and the film per the README and use `r open vela width=640` instead. Explore with `r render frame=130 quality=draft object=flask out=salida/flask.png` or a quoted `'region=[0,0,96,40]'`. Check names with list and [the field dictionary](https://github.com/BenGFly/retina/blob/main/herramientas/ingles.mjs). MCP clients can launch Node with the absolute path to herramientas/mcp.mjs over stdio and call the equivalent tools.

Compare the same frame and crop. Read changed.where and changed.touched before judging the PNG. If approximate is true, render full=true to refresh distant shadows and reflections. Compare strip scores and inspect the worst regions at playback speed. A grade edit should change the picture without retracing. Undo clears **all** overrides. Save approved values in the film, reopen and confirm they survive.
