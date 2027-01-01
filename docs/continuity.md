# Checking continuity

Use `continuity` to decide which seconds of a shot deserve another look. It works offline on the CPU and leaves the film, the animation and any open render session alone.

* During animation, follow a point on the moving part, such as a wheel hub or an eye. You can measure a change in scale, a reversal or an unexpectedly long step before tracing rays.
* After editing, scan a local video. The tool returns likely cuts, flashes and holds with frame numbers and can make a PNG of consecutive frames around each event. Use `strip` in a live session for render flicker.

Both paths return one JSON object. `ok: true` means the input was checked. Read `total`, `byKind` and `findings`. An intentional impact can produce a large jump, and a smooth trajectory can still look rushed.

## First check on a scene

Run from the root with Node.js 22 or later. Building the sample uses the [normal Blood toolchain](../README.md#run-it). PowerShell 7.4 or newer preserves stdout bytes when redirecting a native program.

```powershell
./c.ps1 cortos.pistas_vela.main
./salida/cortos.pistas_vela.exe > salida/poses.json
node herramientas/retina.mjs continuity tracks=salida/poses.json
node herramientas/retina.mjs continuity tracks=salida/poses.json 'cuts=[87,138,222,282]'
```

[The sample](../src/cortos/pistas_vela.blood) uses the candle film's camera, poses and resolution rule. It follows the body and flame at whole and half frames. Inspect the remaining warning around 306.5. The flame starts a jump there. Decide whether the snap helps the action before changing the animation.

To use your own scene, call [`anim.pistas`](../src/anim/proyecciones.blood) with the scene, render settings, subjects, first and last frame, pose function and an optional boolean for half frames. The pose function gets time in seconds. Use a scene you can leave at the last sampled pose. A subject has a name, object index and reference diameter in world units. Its optional centre is in rest space and can follow a bone. The projection uses the centre of the lens, including camera roll and shift. The diameter represents a disc parallel to the image at that depth. Changing the object's shape does not change this reference size.

You can also write the same JSON from an editor. Save the following as `wheel.json`.

```json
{
  "width": 1000, "height": 500, "fps": 24,
  "frames": [
    {"frame": 30, "subjects": {"wheel": [200, 260, 100]}},
    {"frame": 31, "subjects": {"wheel": [210, 260, 100]}},
    {"frame": 32, "subjects": {"wheel": [300, 260, 100]}},
    {"frame": 33, "subjects": {"wheel": [230, 260, 100]}},
    {"frame": 34, "subjects": {"wheel": [240, 260, 100]}}
  ]
}
```

```sh
node herramientas/retina.mjs continuity tracks=wheel.json
node herramientas/retina.mjs continuidad pistas=wheel.json
```

The centre in frame 32 is 80 px from the midpoint of the surrounding poses. Look at the interpolation or the poses used to pad a shot. After correcting that sample to `[220,260,100]` in `fixed.json`, run `continuity tracks=fixed.json before=wheel.json` through the same CLI. The older findings stay under `before`.

* Frames are zero-based, strictly increasing and evenly spaced, with a step of at most one frame. At least three samples and one visible pair within a shot are required. The file limit is 32 MiB and the product of distinct subjects and samples may be at most one million.
* Each point is `[x,y,diameter]` in pixels from the top left. Positive y goes down. Use a stable name and omit a point or set it to `null` when you lose it. Analysis resumes from the next visible pair.
* The Blood exporter keeps coordinates outside the picture. It emits `null` for hidden objects and points clipped in depth. It cannot tell when another mesh covers the point. Check contact and occlusion in the scene.
* Optional top-level `cuts`, `holds`, `cues`, `margins`, `gaps` and `matches` use the format below. Explicit command options override the corresponding fields. For fractional sampling, a marker can differ from its sample by up to the smaller of one ten-millionth of a frame and one ten-thousandth of the sampling interval. This accommodates floating-point rounding.

## Find a sudden turn

A bird can reverse direction without changing speed. To inspect these turns, choose a limit in image widths per second squared. At 24 fps, a change in step from 10 pixels right to 10 pixels left on a 1000-pixel-wide screen measures 11.52. A limit of 10 would flag this turn.

```sh
node herramientas/retina.mjs continuity tracks=fixed.json before=wheel.json maxAcceleration=10
node herramientas/retina.mjs continuidad pistas=fixed.json antes=wheel.json aceleracionMaxima=10
```

With this option, `motion[].maxAcceleration` gives the peak and its central frame. For three consecutive positions, the tool changes each displacement into screen velocity, then divides the length of the velocity change by the time between the two step midpoints. A cut or missing point breaks the measurement. Check `pairs` and the input for gaps if the peak is zero with no frame. A track with only isolated pairs gives that same result.

`abrupt_motion` groups adjacent samples above the limit. In the example the old peak is 92.16 at frame 32. The corrected trajectory moves at constant velocity. Impacts, quick pans and animation on twos can also trigger a warning. At high sampling rates the test accounts for rounding of coordinates and subframe times. When the numbers differ by rounding, the tool checks frame differences, absolute seconds (by division or multiplication by seconds per frame) and an equivalent uniform step. An adjacent sample in the same shot can confirm which calculation preserves constant acceleration. If the choice is ambiguous, all plausible calculations must exceed the limit to trigger a warning. A reported peak can exceed the limit by that numerical margin without triggering a warning. Choose a tolerance for the shot and compare at the same sample spacing. Subframes can reveal a brake between two delivery frames. Keep positions and times in double precision where possible. If the scene already uses single precision, compute time near the start of the shot and compare with a wider sample interval before accepting a borderline result. The tool cannot restore precision lost by an exporter.

## Will a wing leave the frame?

Track a point on the tip of the wing. Set the minimum distance you want between the point and the nearest edge in pixels. To try it with the file above, use the wheel centre and ask for 220 px.

```sh
node herramientas/retina.mjs continuity tracks=wheel.json 'margins=[["wheel",220]]'
node herramientas/retina.mjs continuidad pistas=wheel.json 'margenes=[["wheel",220]]'
```

Frames 30 and 31 form one `frame_edge` finding. The minimum is 200 px at the left edge in frame 30. A negative distance tells you how far the point went out of frame. Look in `motion[].minMargin` for the closest approach even when the point passes. `samples` inside this result counts only measured positions.

* Use one entry per named track. The limit can range from zero to half the shorter image dimension, inclusive. Use zero to check only departures. The top and left edges are inside the frame. The right and bottom edges are outside.
* A point exactly at a positive limit passes. For right and bottom distances, subtraction can introduce rounding error. The check treats differences up to `Number.EPSILON` times the corresponding image dimension as equality when both the distance and limit are positive. Points on or outside the image boundary retain their exact distances.
* Consecutive misses form one finding. Missing or null points, a return within bounds or a cut start a new interval. The first point after a cut is checked too. A requested track with no known positions is an error.
* This checks each tracked point on its own. The reference diameter only measures scale. Choose a stable tip, track several extremities if they alternate, and inspect the silhouettes and any occluders in the image. Motion between samples can still cross the edge.

## Do two shapes appear to touch?

Track a point on each facing edge, such as a beak tip and a wheel rim. For two position tracks named `tip` and `rim`, try a 15 px limit at the resolution of the tracks.

```sh
node herramientas/retina.mjs continuity tracks=flight.json 'gaps=[["tip","rim",15]]'
node herramientas/retina.mjs continuidad pistas=flight.json 'separaciones=[["tip","rim",15]]'
```

Read `gaps` for the minimum Euclidean distance of each pair, the first frame at that minimum and the number of shared samples. A distance below the limit starts a `small_gap` finding. The finding spans a run of consecutive misses. `peakFrame` pinpoints the closest approach within the run. Returning to the limit ends it. A cut starts a fresh check, including the first sample after the cut.

* Give two distinct track names and a positive limit up to the image diagonal. Use each pair once, even in reverse order. Pass an empty array to disable a list saved in the track file. The limit is one million pair samples per file.
* Both points must be in frame at the same sample. Missing, null and out-of-frame positions break the run. A pair with no shared in-frame sample is an error. At a positive distance, equality and tied minima allow for rounding along the line between the points. Distances within that tolerance of the limit are reported at the limit. The first minimum is kept on a tie. Coincident points always trigger a warning.
* The check ignores diameter and depth. Two points can look close while the meshes are far apart. Conversely, another part of a moving outline can hide a point. Use more landmarks, mark hidden points as null and check the rendered frames for occlusion and motion blur.

## Keep the eye on the same spot across a cut

A change of camera can move a face across the frame. Mark the first frame of the incoming shot in `cuts`. To keep a particular point in place, supply its name, that cut and an acceptable displacement in pixels. Add a fourth number to limit the change in apparent diameter as a percentage.

```sh
node herramientas/retina.mjs continuity tracks=flight.json 'cuts=[24,39]' 'matches=[["head",24,40],["head",39,40,20]]'
```

Here the first camera can push in as much as needed. The second match also checks size. A change between 50 and 60 px in either direction is 20% and passes. Set the tolerance to zero to ask for the same position or size.

* Each pair of subject and cut must be unique. At a cut on frame 24, Retina compares 23 and 24, even when the file contains a sample at 23.5. Both exact samples must include a position, with no intervening cut. Positions may be outside the frame.
* Read `matches` in request order. Positive `dx` is right and positive `dy` is down. The distance in pixels is `value`. The percentage in `scaleChange` is 100 times the difference in diameters divided by the smaller diameter.
* When a limit is exceeded, look for `cut_offset` or `cut_scale`. Normal movement checks still stop at the edit. If the two edits have different frame numbers, store the matching cut numbers and limits inside each track file before using `before`.

## Does the audience see where it will land?

Track a **fixed point** on the landing surface. Use the same identifier at every sample. For a cue with a `null` start, the tool measures the uninterrupted time that point stays in frame immediately before the impact. In this example the wheel is only a stand-in for a tracked point. Its centre is on screen through frame 33.

```sh
node herramientas/retina.mjs continuity tracks=wheel.json 'cues=[["wheel",null,34,6]]'
node herramientas/retina.mjs continuidad pistas=wheel.json 'avisos=[["wheel",null,34,6]]'
```

The measured lead is 4 frames, from 30 to 34. This is less than the requested 6, so there is a `short_lead` finding. The `leads` array (`anticipaciones` in Spanish) also includes successful measurements. Use a minimum that fits your shot.

* The name must identify a track. The impact must be a sample time. The measurement stops just before that sample because the collision itself can hide the target.
* Only the centre counts. Left and top are inside, right and bottom are outside. A missing point, a null position, an exit or a marked cut resets the start. A cut at the instant of impact gives zero. Times are in frames, including fractional frames.
* This measures framing within the supplied interval. Start the track early enough. Mark occluded samples as null yourself. Check the actual footage for visibility, legibility and timing. For hand-timed cues, including those spanning cuts, supply the first visible frame as a number instead.

## See the frames behind a track finding

If you have a preview of the same edit, supply it with the projected tracks. Suppose a JSON track covers frames 30 to 90 and the clip begins at frame 24 of the film.

```sh
node herramientas/retina.mjs continuity tracks=poses.json sheetVideo=clip.mp4 sheetStart=24 out=poses.png
node herramientas/retina.mjs continuidad pistas=poses.json videoTira=clip.mp4 inicioTira=24 sale=movimiento.png
```

With MCP, pass `{"name":"continuity","arguments":{"tracks":"poses.json","sheetVideo":"clip.mp4","sheetStart":24,"sheet":true}}`. The report still measures motion in the track coordinates. Run the separate video check below to look for edits and freezes in the encoded copy.

The clip can be smaller. Its aspect ratio and frame rate must match the tracks and it must include every whole frame in the range. Decoding checks the presentation times through the last required frame. The tool cannot identify a different edit with the same format, so use a clip from the same revision and verify its first frame. Omit `sheetStart` for the whole film.

The labels in the PNG and `rows` use the film's frame numbers. A peak at 58.5 normally shows 56 through 60, which are frames 32 through 36 of this clip. Rows move inward at the edges. You need at least five whole frames. For an error between frames, inspect the original poses as well.

## Check the edit

Put FFmpeg and ffprobe on PATH. Use a local constant-rate video, for example H.264 in MP4. The first regular video stream is decoded in presentation order. Frame zero is the first displayed frame. Coordinates refer to the encoded image before any display rotation. Inspect 3 to 7200 frames at a time. When the start is late in the video the decoder also reads the preceding frames to keep indices exact. If a change in resolution, colour metadata or other format settings restarts the decoder’s filter graph, the reader stops to avoid labelling the wrong frames. Export the clip with consistent settings or analyse its shots separately. The reader checks the decoded timestamps against the reported rate. It allows one time-base tick plus one part per million for rounding. A partial read cannot certify the rest of the film. Two video frame rates can differ by up to one part per million when comparing files in different containers.

```sh
node herramientas/retina.mjs continuity video=film.mp4 frame=120 count=48 'cuts=[144]' out=review.png
node herramientas/retina.mjs continuidad video=film.mp4 n=120 cuantos=48 'cortes=[144]' sale=revision.png
node herramientas/retina.mjs continuity video=new.mp4 frame=210 count=56 before=old.mp4 'beforeRange=[180,219]'
```

Use a new PNG path in an existing folder. A sheet needs at least five frames. It shows up to five rows of five frames each by default. With `align`, each pair gets two rows, so three pairs give six rows. `rows` gives the frame numbers. A fractional event needs the whole frames either side of it when available. With no findings, the sheet shows measured cues and closest approaches to frame edges when requested. Otherwise it samples the middle. MCP uses `continuity` and `sheet: true` in place of `out` and returns the PNG in the answer. Use JSON Schema 2020-12 to validate the tool schema. The cue and margin tuples use `prefixItems`.

```json
{"name":"continuity","arguments":{"video":"film.mp4","frame":120,"count":48,"cuts":[144],"sheet":true}}
```

### Check a change in lighting

A video `possible_cut` can include a `lighting` hint (`iluminacion` in Spanish). Look at the lights and the edit together. The finding and its frame stay in the report and in `candidateCuts`.

* `delta` is the mean change in luma, in levels out of 255. A positive value means the image got brighter. Its magnitude must be at least 95% of the mean absolute change.
* `coverage` is the fraction of pixels that changed by at least 8 levels. At least half the thumbnail must change that much.
* `correlation` is the Pearson correlation between the two luma thumbnails. It must reach 0.80 and both thumbnails need a population standard deviation of at least 8 levels.

These checks look for aligned detail through a broad exposure change. A cut to similar framing can also pass. A local light, a camera move or a clipped image can hide the signal. A one-frame flash keeps its own finding.

### Compare the same gesture after a timing change

Find the centre of an action in both edits, counting frames from zero. Suppose the wheel hits the snow at frame 198 in the first edit and at 232 in the new one.

```powershell
node herramientas/retina.mjs continuity video=new.mp4 before=old.mp4 'align=[[198,232]]' out=impact.png
```

For each pair the PNG shows the earlier edit in row A and the current one in row B. Both rows include two frames on either side of the centre. The coloured marks sit below the centre frames. Read `before.rows` and `rows` for their actual numbers. Both sources must include the complete windows within the analysed ranges. This changes only the sheet, leaving the findings unchanged. Add `region` to see the same crop in both edits.

## Tell Retina what you intended

| CLI and MCP | Spanish CLI | Meaning |
| --- | --- | --- |
| `tracks`, `video` | `pistas`, `video` | Choose one local input. |
| `frame`, `count` | `n`, `cuantos` | Start and number of video frames. By default read from zero to the end. |
| `out` | `sale` | New PNG path for the CLI. |
| `sheetVideo` | `videoTira` | Local video to illustrate track findings. Requires `tracks` and a sheet. |
| `sheetStart` | `inicioTira` | Film frame at the start of `sheetVideo`. Non-negative integer, default 0. |
| `region` | `zona` | Video crop `[x0,y0,x1,y1]` in pixels, excluding the right and bottom borders. Useful for a small subject. |
| `cuts` | `cortes` | Sorted first frames of new shots, for example `[15,41]`. Each must match a sample. |
| `holds` | `pausas` | Inclusive ranges such as `[[20,24]]`. Suppress a freeze contained in a range. |
| `cues` | `avisos` | `[["snow",1115,1116,12]]` asks for 12 frames between first seeing the snow and hitting it. For tracks, `[["snow",null,1116,12]]` measures the time in frame automatically. |
| `margins` | `margenes` | Minimum distance of a tracked point from the frame edges `[["wingtip",12]]` in pixels. |
| `matches` | `empalmes` | Maximum point displacement at a marked cut, with optional size change `[["head",24,40,20]]`. |
| `gaps` | `separaciones` | Minimum screen distance between tracked points `[["tip","rim",15]]` in pixels. |
| `maxSpeed` | `velocidadMaxima` | Optional limit in image widths per second. Only for tracks. |
| `maxAcceleration` | `aceleracionMaxima` | Optional limit on the change in velocity in image widths per second squared. Only for tracks. |
| `before` | `antes` | Earlier input of the same type, dimensions and fps. Returns a separate report. |
| `beforeRange` | `rangoAntes` | Earlier video `[first,last]`, inclusive. Use after retiming. |
| `align` | `alinear` | One to three `[before,current]` pairs of absolute video frame numbers, in display order. Requires both videos and a sheet. |
| `limit` | `limite` | Return 1 to 100 findings, default 12. Counts include the omitted findings. |

Marker numbers are absolute within each source. Markers must fit the interval being analysed. By default both inputs use the same command options. With `beforeRange`, only the new video gets the explicit markers. For differently timed tracks put the markers in each file. Compare the same action, even when the frame numbers differ. The tool does not automatically align two edits.

## Read the evidence

Each finding has a frame, seconds from frame zero, a context window, a measurement, its unit, a threshold and a hint. In a sustained run above a limit, `frame` is the first offending sample and `peakFrame` locates the largest value. Inspect that window first. The following heuristics select moments for review.

* **Projected motion.** `pose_pop` looks for an isolated deviation that returns to the previous trajectory. `speed_spike` flags a step exceeding 3.2 times its neighbours with a small noise floor. It checks the edges of a pause if one neighbour moves. If both are still, the step can be part of a held-drawing cadence. Large displacements are covered by `position_jump`. `position_jump` flags over 10% of image width per sample and `scale_jump` flags a larger-to-smaller diameter ratio over 1.15 in either direction. `fast_motion` uses your speed limit and elapsed time. A zoom can be intentional. Compare the same sampling interval when comparing step sizes. To check a delivery frame and its shutter interval, run once on whole frames and again with half frames. A step can be small at the finer spacing but large at playback rate.
* **Cuts.** A marked cut stops ordinary motion comparisons and image differences at the boundary. An `axis_change` can still flag strong opposing screen motion on the two sides when the subject's size and location stay similar. Check the orientation in the actual frames.
* **Video.** The detector compares 160 × 90 luma thumbnails, relative to nearby frames. A strong step of at least 15 levels that stands out locally and does not fit a simple pan may be a `possible_cut`. A strong change followed by a near-return in the next frame is a `flash`. Neither finding proves an editing error. Very small displacements, similar-colour cuts, slow fades, motion blur, camera shake and changes in colour at equal luminance can fool this check. It cannot infer an actor's speed from the video.
* **Pauses and timing.** A `freeze` is an almost unchanged pose or image between movements. The detector discounts regular repeated drawings. For twos and threes it compares the changes between drawings when at least two other steps share that cadence. A single isolated pause can still need review. A `short_lead` reports a cue that falls below the requested time. Larger deficits are shown first within this category. With an explicit start time the label can be any nonempty name.

Watch the flagged passage at playback speed, including the sound. Check it again after changing the camera, poses or edit. A clean report alone cannot certify storytelling, physical contact or timing.

## Reproduce the tests

```powershell
./t.ps1 -k 'pistas '
node --test pruebas/test_continuidad.mjs pruebas/test_cadencia.mjs pruebas/test_anticipacion.mjs pruebas/test_aceleracion.mjs pruebas/test_luz_continuidad.mjs pruebas/test_margenes.mjs pruebas/test_separacion.mjs pruebas/test_empalmes.mjs
node --test pruebas/test_fotogramas.mjs pruebas/test_continuidad_video.mjs pruebas/test_alinear.mjs
```

The last command needs FFmpeg and ffprobe. All three commands run on the CPU.
