# Tools keep user data in the browser

Every tool runs in the browser: no analytics, no third-party requests at runtime, and no user data on the server.
Pairing is the one feature with a server, and it only relays ciphertext. The AES key travels in the pairing link's
fragment (`#k=`), which browsers never send to a server, and leaves the address bar as soon as it is read.

## Consequences

The key used to be in the query string (`?k=`), which sent it to the server on every open (fixed in PR #14). A feature
that needs a value on the server must not put it in the fragment, and a value in the fragment must never be added to
a request.
