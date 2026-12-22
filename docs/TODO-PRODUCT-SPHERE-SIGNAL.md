# TODO: Product Sphere Signal

**Status:** design proposal for a private prototype. Not an implementation, a release decision, or an amendment to [Star Awakening](STAR-AWAKENING.md).

## What the visitor sees

Four satellites sit around the central star. At rest they share the same soft white, shaded porcelain material. Each belongs to a different product, but color is visible only for a moment, as if the receiver caught its signal:

| Product | Color revealed inside its sphere |
| --- | --- |
| nilx.one | Cool violet, an echo of Avaia's trail on the white city map |
| 0xda-market | Cool mint green, bright enough to distinguish it without neon |
| Prism | Mostly clear with a narrow blue-to-rainbow edge, like light splitting at a prism |
| Mind Web | Deep midnight blue with a thin amber crescent on one edge; the light is warm, not the whole sphere |

Keep the palette provisional until it is viewed against the actual scene lighting. The central star and page background do not change color.

## Motion study

- [ ] Start with the existing 3D lighting, sphere geometry, depth and occlusion. In the private preview, send one thin, slightly broken interference band across the four surfaces. Offset their onset slightly so it reads as one passing wave, not four independent blinking lights. No full-screen overlay, camera cut, audio, or repeated strobe.
- [ ] Use roughly **500 ms per sphere** as a starting point: about 80 ms to catch the leading edge, 200 ms with the product color legible, and 220 ms to return to white. Ease the color into the material as the band passes; use a brief, restrained grain at its edge. The band follows the surface and disappears behind occluding objects.
- [ ] Play the group wave once per preview mount, after the satellites are visible and settled enough to read. Then allow a single-sphere repeat on intentional hover, keyboard focus, or touch. Suppress pointer jitter, repeated focus and overlapping effects. Touch feedback must not require a second tap to open a link or delay normal navigation. Verify touch in a private scene without changing the existing star activation gesture.
- [ ] Keep product names and any navigation accessible without color or animation. For reduced motion, suppress the wave and show a static color cue on focus or selection. If 3D is unavailable, keep the ordinary fallback usable; don't add a fake full-screen glitch.
- [ ] Pause when hidden; release renderer resources on unmount. Aim to reuse the existing frame loop and material instances. A small reveal-progress uniform or equivalent adapter-local blend is enough to prototype the effect. Do not add a post-processing stack just for the preview.

## Boundary with the runtime

**Decision — 20 December 2026:** from the start of loading through every stage up to the last one, a sphere means its runtime stage and only that, and is highlighted once while that stage is active. The product reveal below must not play, tint or pulse on a sphere in that period. **When loading ends, the spheres stop being readiness stages and become the four products**; this proposal is the cue for that state. On a failed load they stay stage evidence and never become products.

Which product sits on which sphere is **not decided** and is not implied by the table above. The handover from the last stage color to the product color is also open: it must not read as a new stage. The fourth product is not named yet (Mind Web is a candidate); keep it a placeholder until the owner decides.

[Star Awakening](STAR-AWAKENING.md) already assigns the satellites to real runtime stages and uses persistent color as evidence of stage completion. The proposed **product reveal** is a separate presentation cue: it does not fetch model assets, emit stage events, change progress, imply readiness, or reset a real stage color. First prototype it in a private presentation-only scene or an explicitly separate preview mode. Do not show product tint over live runtime status. Decide later whether the product view is a distinct scene, a mode, or a replacement for the current role of the satellites before integrating it into production.

Keep product palette and cue policy in presentation, and interpolation and shader details in the renderer, consistent with [ARCHITECTURE.md](ARCHITECTURE.md). Don't add a product catalog, routes, or model dependencies to validate the visual idea.

## Review checklist

- [ ] Capture a short desktop and iPhone Safari clip: white at rest → one readable color wave → white again. Record whether the timing is readable without replaying and whether Prism looks distinct from Mind Web.
- [ ] In the same scene, verify keyboard focus, a single touch, rapid repeat input, reduced motion, and fallback. Neither page luminance nor navigation should be disrupted.
- [ ] Check that the preview makes no model downloads, never modifies stage state, and does not alter the public experience. Review the recording and the exact colors before implementation or release decisions.
