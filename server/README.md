# Match server (in progress)

Planned: a Node.js server (Colyseus) where one room is one 20 v 20 match running the shared simulation at
20 to 30 ticks a second. Players send inputs (stick, throttle, fire); the server sends back state. Bots
fill empty seats. Accounts and saves move to a database (Supabase) so progress can't be edited locally.
