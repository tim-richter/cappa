---
"@cappa/server": minor
"@cappa/cli": patch
---

Security: enforce the access token everywhere. With a token set, screenshot images were served without it, and a specially encoded URL could reach the API without it too, capture and approval included. Update if you expose `cappa review` or `cappa serve` beyond your own machine. The review UI keeps working as before; scripts that fetch images have to send the token.
