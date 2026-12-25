# Overhang

A see-through heads-up layer for the Mac. A slim strip at the left edge of your screen shows the time, your timers, the weather and how your Mac is doing. Point at it and the cards slide out. Clicks go through to your apps the rest of the time.

![Cards beside the strip at the left edge of the screen: the time and what is due, a timer, the song that is playing, and unfinished Git work](docs/cards.jpg)

## What it does

- **Edge strip:** the essentials at a glance. Point at the strip and the cards slide out, ready to click. Move away and they fold back.
- **Pop-outs:** a card comes out by itself for about 10 seconds when a timer ends, an agent needs you or a server goes down.
- **Command bar:** press Option+Shift+H and type, in English or Bulgarian. Press Esc to get your screen back.
- **Your own shortcuts:** give any card its own keys in Settings, and they show or hide it from any app.
- **Routines:** chains of steps, such as opening an app, hiding the others, starting a timer or setting the volume.

If you would rather see every card all the time, or nothing at all, choose Cards Stay or Nothing Stays in Settings.

### Cards

| Card | Shows | Needs |
| --- | --- | --- |
| Now | The time, the date and what is due | Due dates come from Ledge, events from Calendar (optional) |
| Timers | Everything that is counting down | |
| Playing | Song, artist and time | |
| Unfinished Work | Git projects with changes you have not committed or pushed | A folder, chosen in Settings |
| Weather | Now, today and tomorrow | A city, chosen in Settings |
| This Mac | Processor, busiest app, memory, battery, disk and network | |
| Servers | Whether your websites and SSH hosts are up | Servers, added in Settings |
| Agents | Coding agents that are working or waiting for you | Belay |

Ledge (notes) and Belay (coding agents) are separate apps and are not part of this repo. Overhang works without them. Notes you type are saved as Markdown files in `~/Ledge`.

### Command bar

![The command bar with "timer 25 physics" typed in, and the cards on both sides](docs/command-bar.jpg)

| Type | What happens |
| --- | --- |
| `timer 25 physics` or `таймер 25 физика` | Starts a 25 minute timer with that name |
| `note buy new batteries` | Saves a note |
| `open safari` | Opens the app |
| `12 * 4.5` | Works it out and offers to copy the result |
| `start study` | Runs a routine |
| `search matterhorn` | Searches the web |
| `settings` | Opens Settings |

## Try it in a browser

This shows Overhang with sample data. It changes nothing on your Mac.

```bash
git clone https://github.com/Yoshitd/Overhang.git
cd Overhang
python3 -m http.server 4391 --bind 127.0.0.1
```

Then open http://localhost:4391 in a window wider than 1000 pixels.

## Install it on your Mac

Overhang runs as an installed [Claude](https://claude.ai) artifact, so you need the Claude app for Mac. There is no separate download.

1. Clone this repo, as above.
2. Open the folder in Claude Code and send this:

   > Create an artifact from the files, exactly as they are, titled Overhang. Declare the capabilities desktop and sample.

3. Open the new artifact in the Claude app on your Mac and click **Install App** at the top. If the button is missing, open the artifact's menu and choose **Install as app**.
4. Open Overhang from your apps, allow what it asks for, and click **Start Overhang**.

| It asks for | Why |
| --- | --- |
| Access To Your Mac | To read battery, disk and Ledge, ask your servers, and run routines |
| Float Over Other Windows | To keep the strip and the cards on top |
| A Way To Call It | For the shortcut or the menu bar icon |
| Notifications (optional) | For timers that end while nothing is on the screen |

**Access To Your Mac is broad.** It lets the app run programs and change files, so read the code before you allow it. Terminal commands in a routine need your approval before their first run, and again after any change.

The built-in Study routine opens the author's own page. Change that step to a page of yours under Routines.

## What leaves your Mac

- **Weather:** the city you type and its location go to [Open-Meteo](https://open-meteo.com).
- **Servers:** Overhang contacts the addresses you add.
- **Web searches:** these open Google in your browser.
- **Claude:** when a line is not understood, you can choose Ask Claude What You Meant. That sends the line and the names of your routines.

## How it is built

Plain JavaScript modules and CSS, with no framework and no build step.

| File | What it is for |
| --- | --- |
| `app.js` | Starts everything and connects the parts |
| `layer.js` | What is on the screen right now, as pure state |
| `hold.js` | The only code that touches the window |
| `edge.js`, `strip.js`, `pops.js` | The edge strip and the pop-outs |
| `panels.js`, `readings.js` | What each card reads and shows |
| `line.js` | Understands the command bar, in both languages |
| `steps.js`, `runner.js` | The steps of a routine, and running them |
| `ds/` | The Cutaway design system: colours, fonts and art |

One rule shapes `hold.js`: whatever goes wrong, clicks must go through to your apps again.

## Licence

Overhang is under the [MIT licence](LICENSE): use it and change it as you like, as long as you keep the copyright notice.

The fonts are not covered by it. They are under the SIL Open Font License, see [ds/fonts/LICENSES.txt](ds/fonts/LICENSES.txt). The Matterhorn is drawn from a public-domain photo of about 1900, Library of Congress, LCCN 2001703299.
