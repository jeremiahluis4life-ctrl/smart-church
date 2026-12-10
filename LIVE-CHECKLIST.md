# Smart Church: live test checklist

## Before you start
- [ ] Start the app with `npm start` in the smart-church folder. Note the **Remote PIN** and **Phone remote** address it prints.
- [ ] Always open the **same address** (`http://localhost:5174`). Services, songs and settings are saved per address, so a different port shows an empty app.
- [ ] Chrome or Edge works best. In Brave, turn Shields off for localhost.
- [ ] Turn off the computer's sleep, screen saver and notifications (Windows Focus Assist).

## Projector / TV
- [ ] Windows display settings: set the projector to **Extend**, not Duplicate.
- [ ] Outputs → **Projector (main)**. In Chrome/Edge it opens on the second screen. If not, drag it there.
- [ ] Double-click the projector window for full screen.
- [ ] Check that the text is readable from the back row, and that nothing is cut off at the edges (some projectors overscan). If it is, turn on "Just scan" or "1:1" in the projector's menu.

## Stage display (monitor for the speaker or band)
- [ ] Outputs → **Stage display**, move it to that monitor, and double-click for full screen.
- [ ] It should show the live slide, the next slide, the clock and the service timer.
- [ ] Try Outputs → "Stage display: only [countdown]", then switch back to "same as main screen".

## Sound
- [ ] Play a video and an audio item. Sound comes from the computer's default output, so set that to the mixer/HDMI in Windows sound settings.
- [ ] The stage display is always silent; only the projector window plays sound.

## Cameras
- [ ] More → Cameras → Find cameras. Allow camera access when the browser asks.
- [ ] Check that the camera shows in the slide thumbnail before going live, then on the projector.
- [ ] A camera can only be used by one program at a time. Close Zoom, OBS camera capture and similar first.

## YouTube / live streams
- [ ] Needs internet. Paste the link from YouTube's **Share** button.
- [ ] With "Hide YouTube controls" on (Settings), use Play/Pause in the Live panel and check it works.

## Recording / livestream (OBS)
- [ ] Add a Browser Source: `http://localhost:5174/?view=lower`, size 1920×1080. Lyrics appear over your camera.
- [ ] Or capture the projector window with a Window Capture.

## Phone remote
- [ ] Phone on the **same Wi-Fi**, open the Phone remote address, and type the PIN.
- [ ] Press Next and Black and check the screen follows.

## Run-through
- [ ] Go through your whole service once: songs, scripture, a countdown, a message, Black, Logo.
- [ ] Reload the presenter window once mid-slide: the projector should keep showing the slide.
- [ ] Unplug and replug the projector cable once, then reopen Outputs → Projector if the window moved.
