# Project Context: Our 10th Month Anniversary — Digital Bouquet

## Purpose

This is a personal anniversary gift for my girlfriend, celebrating our tenth month together.

Create a unique, interactive digital experience—not a conventional website. It should feel like a bouquet made from stardust, existing inside a completely black digital environment.

## Artistic vision

The main subject is a beautiful bouquet of 5–7 pink oriental/stargazer lilies.

The flowers must be constructed programmatically using thousands of tiny particles rather than static flower images. The particles should form recognizable, detailed three-dimensional petals, stamens, pollen, stems, and leaves.

The bouquet should be wrapped in elegant dusty-pink paper.

Visual identity: romantic, sophisticated, delicate, cinematic. Use blush pink, rose pink, pale white, and subtle champagne-gold particles against a nearly pure black background.

Avoid cartoonish flowers, excessive neon, generic particle effects, blocky Minecraft-like shapes, and cheap-looking 3D graphics. The two supplied reference images are inspiration only; create an original design.

## User experience

1. The website opens to a black screen with a tiny glowing pink particle and a subtle invitation to click.
2. Clicking triggers a cinematic animation in which particles emerge from darkness and assemble into the bouquet.
3. The finished bouquet remains on screen as the centerpiece.
4. The user can drag to rotate it, inspect it from different angles, and zoom in and out.
5. Double-clicking the bouquet triggers a second particle animation.
6. The particles rearrange into the message: **“Happy 10th Month ♡”**
7. A smaller secondary line reads: “Ten months of us. And countless more to come.”
8. The user can return to the bouquet without refreshing the page.
9. On mobile, support touch rotation, pinch-to-zoom, and double-tap.

## Technical requirements

Use React, Vite, Three.js, and WebGL. React Three Fiber and Drei may be used where helpful.

Generate the flower geometry and particle positions programmatically. Do not use a pre-rendered flower image or video as the main bouquet.

Use GPU-friendly particle rendering such as THREE.Points, BufferGeometry, and custom shaders where appropriate. Avoid thousands of individual mesh objects. Reuse geometries and materials, keep animation work out of React's render cycle, and dispose of resources properly.

Use adaptive rendering quality so the experience remains usable on ordinary laptops with integrated graphics and on phones. Start with a modest particle count and increase only when performance allows. Prioritize stable frame pacing and recognizable lily shapes over maximum particle count. Cap device pixel ratio and reduce effects or resolution when necessary.

Keep post-processing, bloom, shadows, and other expensive effects restrained. The low-quality mode must still look beautiful.

## Suggested development stages

Build and validate the project incrementally:

1. Create one convincing, recognizable 3D particle-based pink lily.
2. Refine petal curvature, speckles, stamens, colors, and particle distribution.
3. Build a natural bouquet from multiple lilies, stems, leaves, and wrapping.
4. Add drag rotation, zoom, and touch controls.
5. Add the opening particle-formation and blooming animation.
6. Add the double-click particle-to-typography transformation.
7. Optimize for low-end hardware and mobile.
8. Test the full experience and prepare it for deployment.

Do not build every feature at once. First make one lily look exceptional. Do not proceed to the full bouquet until the flower geometry and particle treatment are convincing.

## Design priorities

In order of importance:

1. Beautiful, recognizable, detailed pink lilies.
2. Convincing particle-based construction.
3. Natural bouquet composition and elegant wrapping.
4. Smooth, cinematic animations.
5. Genuine 3D interaction.
6. Memorable anniversary-message reveal.
7. Compatibility with lower-end hardware and mobile devices.

## Final feeling

The finished experience should feel like receiving a bouquet that exists inside a little universe of its own: a bouquet made of light, assembled just for her.
