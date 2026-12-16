# Game rooms (online play)

Lets people play the games together on different phones. One player makes a room and
gets a 4-letter code and a link; friends open the link and join. It answers only at
`https://sujangainju.com.np/api/rooms...`; the rest of the site stays on GitHub Pages.

It is a small Cloudflare Worker (`rooms.js`) with two Durable Objects:

- **Room**, one for each room code. It gives seats in join order, knows who the host is
  (the player who made the room) and passes messages between the players. It runs no game
  rules. It sleeps between messages (WebSocket Hibernation), so a quiet room costs nothing.
- **Budget**, one for the whole site. It counts everything the service costs each day and
  says no once the daily budget is used (see below).

The games themselves run in each player's browser. The host's browser decides everything
that needs one answer for everybody: dice, dealing cards, computer players, hidden cards.

## Set it up (once, about 5 minutes)

You need Node.js and the Cloudflare account that manages `sujangainju.com.np`.

1. Open a terminal in this folder (`_src/rooms`).
2. Run `npx wrangler@4 login` and allow access in the browser window that opens.
3. Run `npx wrangler@4 deploy`.
4. Open <https://sujangainju.com.np/api/rooms/health>. `{"ok":true}` means it works.

Run step 3 again whenever `rooms.js` or `wrangler.toml` changes. Pushing the site does
not update it.

## The daily budget: why it can never pass the free limits

Cloudflare's free plan allows 100,000 Worker requests and 100,000 Durable Object requests a
day (reset at 00:00 UTC). The page opener in `_src/worker` uses the same Worker allowance.
This service keeps itself to `DAILY_BUDGET` = 60,000 operations a day, 60% of each.

Every request the service causes is counted as one operation, Worker and Durable Object
requests together (so the count is always at least as high as either of the two):

| What happens | Operations |
| --- | --- |
| Make a room: the Worker request, the Budget call, setting up the room, the room's closing report | 4, plus the room's first 50 |
| Join or reconnect (each WebSocket upgrade): the Worker request, the Budget call, the room | 3 |
| Every message a player sends (moves, pings every 25 s, anything) | 1 |
| A room alarm (idle and time checks, about every 15 minutes) and a player's connection closing | 1 |
| A room asking Budget for more | 1, plus the 50 it gets |

How it is kept:

- Budget keeps one counter for the current UTC day and saves it to storage before it answers,
  so a restart never loses count. At 00:00 UTC the counter starts again from 0.
- Budget only says yes if the whole cost fits: `used + cost <= DAILY_BUDGET`. So the counter
  can never go past the budget. The Node tests check this, also with random traffic.
- To keep its own cost small, a room gets 50 operations at a time and counts them itself
  (one Budget call per 50 messages). It asks for the next 50 while it still has 20 left. If
  Budget says no, the room tells everyone "Online play has reached today's free limit. You
  can keep playing on one device; it opens again after 00:00 UTC." and closes. Making rooms
  and joining are refused the same way (HTTP 429 or a WebSocket that only says why).
- A room's 50 belong to the day they were given: after 00:00 UTC it asks again. When a room
  closes, it gives back what it did not use that day (keeping 10 back for messages still on
  the way).
- **Fail closed:** if Budget cannot be reached, does not answer within 5 seconds, or anything
  goes wrong, the answer is no. A missing or broken `DAILY_BUDGET` counts as 0.
- Once Budget has said the day is used up, each copy of the Worker stops asking it for
  5 minutes and refuses at once, so refused requests cost no Durable Object requests.

A few requests are not counted, because counting them would cost a request too: refused
requests (wrong website, bad address, refused after the budget is used), `/api/rooms/health`,
and a message or two still on the way while a room closes. They all end straight away, and the
other 60% of the free allowance is far more than they can use in normal life. To stop someone
hammering the address on purpose, add a rate limit like the page opener's in `wrangler.toml`.

Other limits, all in `rooms.js`:

- at most `MAX_ROOMS` (20) rooms open at once, 6 connections and 6 seats a room;
- a message may be at most 8 KB; more than 30 messages a second from one player are dropped
  with a warning, and a player who keeps doing that for 5 seconds is disconnected;
- a room closes after 15 minutes without a message (pings do not count) and after 3 hours
  in all;
- storage holds only the room's details (seats, who is host, the game settings) and is
  deleted when the room closes. Budget stores two small records. Storage writes stay far
  below the free plan's 100,000 a day, as each one goes with a counted operation;
- only pages from `https://sujangainju.com.np` may connect (and `http://localhost` when
  `DEV = "1"`, which only the local dev server sets).

## Change the limits

Edit `[vars]` in `wrangler.toml`, then run `npx wrangler@4 deploy`. Keep `DAILY_BUDGET` at
70,000 or less while the page opener shares the free plan (it is 60,000). The other numbers are at the top
of `rooms.js` (chunk size, room lifetime, message size and rate).

## Turn online play off

- On the pages: set `"online_play": false` in `_src/custom/settings.json`, build and push.
  The "Online" choice disappears from the games; playing on one device still works.
- On the server: set `DAILY_BUDGET = "0"` and deploy, so everything is refused. To remove it
  completely, delete `game-rooms` under Workers in the Cloudflare dashboard.

## Try it on this computer

```
node _src/rooms/dev-server.mjs
```

This runs the same `rooms.js` on <http://localhost:8788> with no npm packages: a small
stand-in for Cloudflare keeps the Durable Objects in memory, runs alarms with timers and has
its own WebSocket server. Pages on <http://localhost:4173> (`make serve PORT=4173`) use it
automatically. To see the daily limit message, start it with `DAILY_BUDGET=200`, or open
<http://localhost:8788/__dev/budget?set=200> while it runs (and `?set=60000` to undo).
<http://localhost:8788/__dev/status> shows today's count. Both `/__dev` addresses exist only
in the local server.

## Add online play to a game

Load the client on the game's page: add `"online"` to `"uses"` (after `"sfx"`) and to
`"styles"` in its file in `_src/pages`. Then in the game's script:

```js
// 1. How to play. mode is "cpu", "local" or "online".
Online.modePicker(box, { game: "ludo", allowCpu: true, onChoose: function (mode) { ... } });

// 2. The lobby, when "online" is chosen (or the page was opened with ?room=ABCD).
Online.lobby(box, {
  game: "ludo", title: "Ludo", minPlayers: 2, maxPlayers: 4, allowCpuFill: true,
  code: Online.roomFromUrl(),            // join at once when opened from a link
  options: function (el, room) {         // host only: game settings; return a function
    el.innerHTML = "...";                // that gives the settings when Start is pressed
    return function () { return { speed: "normal" }; };
  },
  onStart: function (room, config, resumed) { ... },   // config.cpu: seats for computers
  onOffline: function () { /* play on this device instead */ }
});

// 3. During the game.
room.seat; room.isHost; room.seats;      // [{seat, name, type: "human"|"cpu", online, left}]
room.send({ type: "roll", value: 4 });   // to everyone else; or room.send(data, seatNumber), room.send(data, "host")
room.on("msg", function (data, fromSeat) { ... });
room.on("seats", fn); room.on("reconnecting", fn); room.on("reconnected", fn);
room.on("closed", function (info) { /* info.text says why; go on offline */ });
room.leave();
```

Rules that keep games fair and cheap:

- The host's browser decides dice, deals and computer moves, and sends the results. Other
  players send only what they chose (a move, a card), and the host checks it.
- A player who reloads gets the same seat back (the seat token is kept in sessionStorage as
  `room-ABCD`). Send the whole game state when someone comes back ("reconnected", or a seat
  turning online again in "seats"), so a missed message never matters.
- Every message costs one operation of the daily budget. Send one message per move, never a
  stream (no timers or animations over the network), and put extra details (such as clock
  times) inside the move messages.

Chess (`js/tools/chess.js`, search for "Online") is the worked example: moves as `e2e4`,
the host's clock times inside its moves, a full sync after a reload, draw offers, resigning
and claiming the win when the other player has been away for a minute.

## Messages

The client speaks JSON over the WebSocket:

| From a player | Meaning |
| --- | --- |
| `{t:"msg", to, data}` | pass `data` to `"all"` (everyone else), `"host"` or a seat number |
| `{t:"start", config}` | host only: start the game, `config` goes to everyone |
| `{t:"kick", seat}` | host only: remove a player from the room |
| `{t:"leave"}` | leave; when the host leaves, the room closes |
| `{t:"hello"}`, `{t:"ping"}` | answered with `{t:"pong"}`; not counted as activity |

| From the room | Meaning |
| --- | --- |
| `{t:"welcome", code, game, max, seat, token, host, seats, started, config}` | you are in |
| `{t:"join", seat}`, `{t:"seats", seats}` | someone joined; the seats changed (`online`, `left`) |
| `{t:"start", config, seats}` | the host started the game |
| `{t:"msg", from, data}` | a message from seat `from` |
| `{t:"warn", code}` | `rate`, `too_big` or `bad`: a message was dropped |
| `{t:"error", code, text}` | could not join (`not_found`, `full`, `started`, `budget`, `rooms`, `unavailable`) or removed (`kicked`, `replaced`, `rate`) |
| `{t:"closed", reason, text}` | the room closed (`host_left`, `idle`, `lifetime`, `budget`, `unavailable`) |

A player away for less than 60 seconds keeps the seat. If the host does not come back in
that time, the room closes with "The host left". In the lobby, another player's seat opens
again after 60 seconds; once the game has started it is kept for them.

## Per-visitor limit

Each visitor may make about 20 requests a minute to create, join or reconnect
(`[[ratelimits]]` named `VISITORS` in `wrangler.toml`, the same kind of limit the page
opener uses). Requests refused by this limit never reach the rooms or the daily budget,
so one visitor cannot use up the free allowance with refused requests. Messages inside
a room are limited by the room itself (30 a second per player, 8 KB each).

The free plan never bills: if any free limit were reached, Cloudflare would refuse
further requests until the next day. The daily budget keeps online play well below that.

## Quick match (playing anyone)

The lobby's "Quick match" button joins a queue for that game and number of players
(`GET /api/rooms/match/GAME/ws?min=2&max=4`), handled by the `Match` Durable Object
(one per queue, binding `MATCH`, migration `v2`).

- Two-player games are matched as soon as two people are waiting. Games for more
  players wait 12 seconds for extra people (or until the table is full), then match
  everyone waiting.
- The queue opens a normal room for them. The first person in the queue becomes the
  host and gets the room's token; the others get its code and join as usual. The
  host's browser starts the game by itself when everyone has arrived, or after
  15 seconds with whoever is there (empty seats become computers where the game allows).
- At most 8 people wait in one queue. Nobody found in 2 minutes: they are told so and
  can try again, play the computer, or make a room for friends.
- Budget: each queue connection costs 3, and every other event of the queue (an alarm,
  a message, someone leaving) costs 2, all counted by the Budget object before they
  happen. Matching opens a room, paid for like any room. If Budget says no, everyone
  waiting is told and let go. Waiting itself is free (the connections hibernate).
- No names, chat or accounts: players show as Player 1, Player 2 and so on, and only
  the moves are passed on.

Games add `onComputer` to `Online.lobby` (switch to Computer mode) so the lobby can
offer "Play the computer" when nobody is found; `{quick: false}` hides the button.

Deploying adds the new `Match` class through the `v2` migration in `wrangler.toml`:
`npx wrangler@4 deploy` handles it.
