## New in 1.0.3

- **Fixed:** the game could freeze when you change the party line-up. Reported in [issue #2](https://github.com/radiant-rodent/dqxi-60fps/issues/2), thank you!

**Why it happened:** the mod draws an extra picture between two normal ones. When a new party member was still loading, that extra picture could try to draw them too early, and the game got stuck. Now the mod skips the extra picture until loading is done.

**To update:** replace the old `code.ips` with the new one.

## About the mod

Makes the game run at a smooth 60 FPS instead of 30, in 3D and 2D mode. The game does not get faster, only smoother.

**Which file?**
- `60-FPS-1.0.3.zip`: to play
- `60-FPS-1.0.3-DQXI-Studio.zip`: only for [your own mods in DQXI Studio](https://github.com/radiant-rodent/dqxi-60fps/blob/main/docs/STUDIO.md)

**Install**
1. Unpack the zip.
2. In your 3DS emulator, right-click the game and choose **Open Mods Location**.
3. Copy the `exefs` folder into it. If there is one already, merge them and keep all files.

**Made for [World Tree Translation](https://github.com/World-Tree-Translation/DragonQuestXI3DSTranslation).** Install the translation first. If your version is not listed as working below, don't use the mod yet: the game can crash.

It also works on the untouched Japanese game.
