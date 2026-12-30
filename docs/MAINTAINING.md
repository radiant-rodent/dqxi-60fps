# For maintainers

## New versions of the translation

The mod is one 2 KB patch (`patch/code.ips`) for the code of the original game. It keeps working as long as a new
version of the translation leaves the places alone that the mod changes or relies on. An action checks this once a day:

| Result | What happens |
|---|---|
| It fits | The version is added to the list in the release. The download stays the same. |
| The translation changed a function the mod relies on | Listed as "Does not work yet", and an issue is opened. Play it; if all is fine, add the code from the issue to `patch/needs.json`. |
| Both change the same place | Listed as "Does not work yet", and an issue is opened. The mod has to be adapted. |

The check compares the two patch files only. There is no game code and nothing of the translation in this repository.
It cannot play the game, so "fits" is not the same as "played".

GitHub pauses scheduled actions after 60 days without a commit. It sends an e-mail before; one click under Actions turns
the check on again.

To check a package yourself (needs [Node.js](https://nodejs.org) 20 or newer):

    node tools/check.mjs dqxi-en-v1.1.zip

## Changing the mod

`source/fps60.py` has the assembly source with comments. It needs `pip install keystone-engine` and the decompressed
`code.bin` of the game with the translation, and writes `code/code.bin` next to the `source` folder:

    python source/fps60.py translation.bin
    node tools/make-patch.mjs translation.bin code/code.bin

Then raise `version` in `patch/needs.json`, add what the new code relies on to `watch`, change the file names in `README.md` and
`RELEASE.md`, commit, and run the action "Make a release". The text of the release comes from `RELEASE.md`.
