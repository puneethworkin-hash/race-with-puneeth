# RACE WITH PUNEETH — online multiplayer starter

This project keeps the existing dark/lime website style and adds a Three.js 3D oval racing scene plus a Socket.IO room server.

## Deploy the multiplayer server (free test hosting)
1. Create a GitHub account if you do not already have one.
2. Create a new repository named `race-with-puneeth` and upload the contents of this folder.
3. Create/sign in to Render at https://render.com/.
4. Choose **New + → Web Service**, connect the GitHub repository, and choose the **Free** instance.
5. Render should detect `render.yaml`. Confirm build command `npm install`, start command `npm start`, and deploy.
6. When the service is live, open `https://YOUR-SERVICE.onrender.com/health`. It should show `{"ok":true,...}`.

## Point the Netlify website to the server
The website is served by the same Node server on Render, so the Render URL works immediately. To keep your existing Netlify domain, set the Socket.IO URL in `public/index.html` to your Render URL:

- Find `const socket = window.io(window.RACE_SERVER_URL || window.location.origin);`
- Replace it with `const socket = window.io('https://YOUR-SERVICE.onrender.com');`
- The Socket.IO client library is loaded from the Socket.IO CDN already, so no other script change is needed.
- Upload the updated `public` folder to your Netlify site's deploy page.

## Important free-tier notes
Render's free web services sleep after 15 minutes without inbound traffic. The first connection after sleep may take about a minute. This free setup is for testing/hobby use, not production uptime. See https://render.com/docs/free.

## Included
- Four tracks and four selectable car styles
- Room codes, maximum four players, host start control
- Live player positions, lap progress and leaderboard
- Three.js 3D circuit, keyboard and mobile touch input

The current prototype uses simplified arcade physics and an oval circuit. It is a playable foundation, not a finished realistic commercial racing simulator. Test with two browser windows after deployment.
