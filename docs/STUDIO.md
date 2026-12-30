# Use the mod in DQXI Studio

For when you make a mod of your own and want 60 FPS in it, or want to build a `.3ds` or `.cia`. Just want to play? Use
the normal download, you don't need Studio.

You need [DQXI Studio](https://github.com/radiant-rodent/DQXI_Studio/releases/latest) 0.3.0 or newer, set up with your
own copy of the game.

## Add it

1. Download `60-FPS-...-DQXI-Studio.zip` from the [latest release](../../../releases/latest). Don't unpack it.
2. In Studio, choose **World Tree Translation** in the game menu at the top right.
3. Open **File > Add someone else's mod...** and press **Choose a .zip...**
4. Studio shows what is in the mod. Press **Add to my mod**.
5. Press **Play** to try it.

![The window "Add someone else's mod" with 60 FPS loaded](add-in-studio.png)

If Studio asks you to save first, press **Save everything**. If it says that both mods change the same thing, take all of
"theirs" for 60 FPS or leave it out: half of it does not work.

Your version of World Tree Translation has to be in the list of supported versions in the release. Studio does not check
that for this mod.

## Build a .3ds or .cia

This needs a DQXI Studio **newer than 0.3.0**. Version 0.3.0 stops with "rebuilt ExeFS is ... bytes".

1. Add the mod as above.
2. Open **File > Export for 3DS or emulator...**
3. Under **Export for 3DS / Sharing**, choose the format and press the export button below it:
   - **Full ROM image (.3ds)**: about 4 GB, in `out\3ds` of your project
   - **Installable CIA (.cia)**: about 2.7 GB, in `out\cia` of your project

The file has the game, the translation and the mod in it. It is for yourself: please don't share it.

Both files start in Azahar. On a real 3DS the mod will probably not work.

## Update it

Undo the old version in **File > See my changes...**, then add the new .zip.
