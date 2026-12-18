# RACE WITH PUNEETH

The site and Socket.IO multiplayer server run as one Node web service. The game keeps room state on the server: room membership, host permissions, car physics, lap progress, leaderboard order, and the winner. Room codes are six characters, with four racers maximum.

## Deploy while keeping the existing Netlify address

1. Put the contents of this folder in a GitHub repository you control.
2. In Render, create a **Blueprint** from that repository. Render reads `render.yaml`, installs the packages, starts the game server, and checks `/health`.
3. After Render gives you a service URL such as `https://race-with-puneeth.onrender.com`, open the service's environment settings and set `CORS_ORIGINS` to your existing Netlify site origin, with no trailing slash (for example, `https://glittering-lily-400fe3.netlify.app`). Save the change and let Render redeploy.
4. In `public/index.html`, change the `RACE_SERVER_URL` line to use your actual Render service URL, for example `window.RACE_SERVER_URL = 'https://race-with-puneeth.onrender.com';`.
5. Publish that updated `index.html` to your existing Netlify site. Keep the existing Netlify site address and the metadata already in the page.

For a single-origin setup instead, open the Render service URL directly; the server serves the same page and multiplayer API together.

Render's free service may sleep when idle; the first connection after sleep can take a little longer. Rooms are held in server memory, so use a single service instance and active rooms end when that process restarts. Use a paid always-on instance for consistent play.

## Run locally

Requires Node.js 20 or later.

```sh
npm install
npm start
```

Open `http://localhost:3000`. Run `npm test` for the multiplayer room and race simulation checks.

## Multiplayer behavior

- The host chooses track and lap count when creating a room. Up to three friends can join with its code.
- The host alone can start a waiting race. Joining is closed once the race starts.
- Movement and lap progress are simulated by the server from bounded input updates; clients cannot submit their own position or winner.
- The first racer to complete the configured laps wins. If the host disconnects, host controls transfer to the next connected player.
- Four tracks and four cars are selectable. Car choices have distinct speed and handling characteristics.
