---
title: Rubens Tube Relay
emoji: 🔥
colorFrom: yellow
colorTo: red
sdk: docker
app_port: 7860
pinned: false
---

# Rubens Tube relay

Links the Rubens Tube TV page to its phone remotes. This is the `relay/` folder from
[markplaga/Boxsmith](https://github.com/markplaga/Boxsmith/tree/main/relay), unchanged apart from its
name, so the two apps never share rooms or limits. It only passes messages between the screens of one
room. Nothing is stored.

- `GET /` answers `Rubens Tube relay OK` (health check).
- WebSocket at `/ws`. The first message is `{"t":"join","room":"482917","role":"host"|"remote"}`.
  The TV joins as host; phones join as remotes (up to 8). After that the relay sends the host's
  messages to every remote and each remote's messages to the host.

## Limits

- 60 messages a second per screen; past that the sender gets `{"t":"error","code":"rate_limited"}`.
- 32 MiB per message. Music files from a phone travel as 1 MiB `chunk` pieces
  (`{"t":"chunk","id","part","of","data"}`) and are confirmed with a `got` message.
- The relay pings every 25 seconds. If the TV drops, its room is kept for 10 minutes: phones get
  `hostgone`, then `hostback` when it returns.

## Deploying as a Hugging Face Space

1. Create a Docker Space named `MarkTheArtist/rubens-tube-relay`.
2. Push the contents of this folder to it (`Dockerfile`, `package.json`, `server.js`, this README).
3. In the Space settings add the variable `ALLOWED_ORIGINS=https://markplaga.github.io` so only the
   Rubens Tube pages can connect. Leave it unset while testing from `localhost`.

The site then connects to `wss://marktheartist-rubens-tube-relay.hf.space/ws`. If that Space never
answers, the pages fall back to the Boxsmith relay. `?relay=wss://host/ws` on either page overrides the
address and is remembered.

## Running locally

```
npm install
node server.js          # listens on :7860
```

Open the TV page with `?relay=ws://localhost:7860/ws` and the remote with the same setting.
