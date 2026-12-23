# Luna art-deco concierge — isolated evaluation
Model: Flapper, 1DesignTool, https://1designtool.com/3d/models/flapper . License https://1designtool.com/3d/license permits commercial apps, modifications and renders; prohibits standalone redistribution. Evaluate a burgundy/gold dress, pearl jewelry and remove the cigarette holder. Publish only finished rendered video/poster if accepted, never the raw source asset.
Motion: TCW Runway Catwalk, TenacityClothworks, https://tenacityclothworks.itch.io/tcw-runway-catwalk . Publisher permits commercial 3D projects; credit retained. Dedicated four-step 2.25-second motion, 48 fps, root-motion and in-place BVH. Use ordinary public download flow only; no login, payment or bypass.
No purchase, production change, or cloud GPU. The candidate must be judged from actual frames and motion; the preview job does not automatically promote it.

Revision 2: first visual preview rejected for arms spread too wide and possible prop fragments. Align source/target bind segments, test actual authored forward root motion (one loop) and capture named mesh/material diagnostics. This remains an isolated visual experiment, not an approved character.

Revision 3: discovered the invalid travel calculation was Vector3.multiply(number), which produces NaN. Use multiplyScalar and validate all source keys, sampled values, root positions and final travel. Render over the original local brewery/cellar backdrop from DEV. No change to live avatar.
