# Deck 90 for Volumio

**A "now playing" screen for the living-room TV, built to be driven with a remote control.**
It replaces Volumio's TV screen with a lighter, nicer one: live VU meters and spectrum, karaoke lyrics, weather,
real quality all the way to the DAC, and a "rack" mode that looks like a hi-fi system.

> ⚠️ **ALPHA (0.5.1).** Only tested on the author's setup: Raspberry Pi 5 + Volumio 4.264 + HDMI TV.
> Back up your Volumio before installing. The interface is in Spanish for now.

![Deck 90 rack mode](docs/capturas/deck90-rack.jpg)

## Features

- Remote TV (extra): see and control the TV screen from a PC browser (noVNC), with an optional password.
- On a tablet or phone: scan the QR in Settings → System and control it by touch like a small stereo; you can even turn the TV screen off. Each device can keep its own layout (e.g. Rack on the tablet, Classic on the TV).
- Adapts to the screen shape: 16:9 TV, hi-fi style bar displays (1280×400, 1920×480), 7" touch screens and 3.5" mini screens, each with its own layout.
- Now-playing screen designed at 1920×1080 (auto-scales to other resolutions): big cover, blurred background, track info, progress bar, "up next".
- Live VU meters and spectrum (8 meter models incl. animated cassette decks, 3 spectrum analyzers) with automatic shuffle and smooth crossfades.
- **Rack mode**: all units stacked on the right (cassette deck, needle meters, LED meter, 10-band spectrum), info on the left.
- Realistic cassettes: tape moves with the remaining time, reels spin like a real deck, clickable transport buttons, tap the display for countdown.
- Synced karaoke lyrics (LRCLIB), real covers for web radios (iTunes), station cards (radio-browser).
- Top panel: weather with forecast and severe-weather warning (Open-Meteo, no API key), source logo and real output quality, volume, system monitor (temp, CPU, fps), clock and sleep timer.
- Full-screen settings, queue view, and an idle clock with weather in 4 styles: animated live **Sky**, **Flip**, **Hi-Fi** (7-segment display) and **Simple**.
- Shortcuts screen (★): favourite radios with logos, favourites and libraries as tiles. Audio CD source and quality (USB drive + Volumio CD plugin).
- Works with remote control, gamepad, keyboard, mouse and touch.
- Self-healing: falls back to the previous screen if it fails to start, restores the kiosk config if Volumio rewrites it, AirPlay watchdog.

## Requirements

- Volumio 4 (Bookworm) on Raspberry Pi (tested on Pi 5).
- Volumio's **Touch Display** plugin enabled (HDMI kiosk).
- Volumio's **PeppyMeter Basic** plugin installed (provides `libpeppyalsa.so`; it can stay disabled).

## Install (alpha)

```bash
git clone https://github.com/djkollmax/deck90-volumio.git
cd deck90-volumio
sudo bash install.sh --ciudad "London" --lat 51.51 --lon -0.13
```

Uninstall: `sudo bash uninstall.sh`. From a PC or phone: `http://<volumio-ip>:8766/pantalla/`

## License

MIT — see [LICENSE](LICENSE) and [THIRD_PARTY.md](THIRD_PARTY.md). Deck 90 is a project by Damián, built with help from Claude.
