# Saywise — Conversation Coach

A responsive conversation-practice website connected to the existing ElevenLabs agent **ATTRACTIVE — Conversation Coach**. It includes six roleplay scenarios, live voice sessions, and ElevenLabs' conversation transcript and end-of-session feedback.

Practice days and streaks are stored in this browser only. A day is counted when ElevenLabs starts a call; transcripts and audio are not stored by Saywise. The progress card updates on the next page load after a call starts.

It also installs as an app: a web app manifest, generated icons, an apple-touch-icon and a service worker that caches the page shell (never the API) so the home-screen icon opens instantly.

## Start locally

1. Copy `.env.example` to `.env`.
2. Set `APP_PASSWORD` to the password that unlocks the app. There is no default: with no `APP_PASSWORD` the login page refuses everyone.
3. Add an ElevenLabs API key with Conversational AI access after `ELEVENLABS_API_KEY=`. Keep the key in `.env`; never put it in browser code or share it in chat.
4. Run `npm start` from this folder, then open [http://localhost:4173](http://localhost:4173) and enter the password.
5. Choose a scenario and click **Start voice roleplay**. The voice panel opens; click its start button and allow microphone access when the browser asks.

The local server requests a short-lived signed conversation URL from ElevenLabs. It keeps the API key server-side, serves only the website's public files, and requires a login session for every page, asset and API call. No npm packages are required; Node 20 or newer is needed for `process.loadEnvFile`. The browser downloads ElevenLabs' official widget from unpkg when you start a voice session.

## Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `APP_PASSWORD` | yes | The password that unlocks the app. No default; if unset, nobody can sign in. |
| `ELEVENLABS_API_KEY` | yes for voice | Server-side key used to request signed conversation URLs. Never sent to the browser. |
| `ELEVENLABS_AGENT_ID` | optional | Agent to talk to. Defaults to the existing Conversation Coach agent. |
| `APP_SESSION_SECRET` | optional | Extra secret for signing the login cookie. If unset, it is derived from `APP_PASSWORD`. |
| `PORT` | optional | Port to listen on. Hosting providers set this themselves. |
| `HOST` | optional | Interface to bind. Defaults to `0.0.0.0`. |

## Sign in, sign out, sessions

A correct password sets an HttpOnly, SameSite=Lax cookie that lasts 30 days. It is marked Secure whenever the request arrives over HTTPS, so it works the same behind a hosting provider's proxy. Ten wrong passwords from one address in ten minutes pause further attempts for that address. `/logout` clears the cookie and returns to the login page.

Without a session, page loads redirect to `/login`, and asset or API requests get a 401 instead of the app. The manifest and the icon files are the only public assets, so a browser can still read them for installation; every page, stylesheet, script and API call needs the session.

## Deploy

Any host that runs a Node server and lets you set environment variables works. Two free options:

- **Render** (free web service): sign in, create a Web Service from this repository, build command `npm install`, start command `npm start`, add the environment variables above. Free services sleep after 15 minutes without traffic and take about a minute to wake. 750 free instance hours a month, which covers one always-requested service.
- **Koyeb** (free instance): create a Web Service from this repository, run command `npm start`, add the same environment variables. The free instance scales to zero after an hour without traffic and wakes in seconds. One free service per organisation, 512 MB RAM.

Both give an HTTPS URL, which phone browsers require before they will grant microphone access. Set `APP_PASSWORD` and `ELEVENLABS_API_KEY` in the host's dashboard, never in the repository.

## Install on a phone

- **iPhone (Safari):** open the HTTPS URL, sign in, tap Share, then **Add to Home Screen**.
- **Android (Chrome):** open the HTTPS URL, sign in, tap the menu, then **Install app** / **Add to Home screen**.

## Privacy and access

The agent is configured to require authentication. Saywise requests a signed URL for each session and does not change the agent's access settings. ElevenLabs currently has voice recording disabled for this agent and audio deletion enabled; its conversations have a 30-day retention setting. Review the agent's privacy configuration before publishing the website or inviting other users.
