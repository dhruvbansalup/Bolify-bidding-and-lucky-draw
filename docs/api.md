# HTTP and WebSocket reference

Paths are same-origin. Send JSON for writes. All routes below start with /api. Cookies are HttpOnly. The web client also supplies X-Bolify-Session to reject stale tabs. Never log PINs, cookies, phone numbers or complete invite URLs.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /home | Host setup state or signed-in dashboard with members, groups and unexpired rooms |
| POST | /host | First setup with name, password and setup=true, subsequently password only |
| POST | /logout?host=true | Revoke host login. Omit the query for member logout |
| POST | /members | Register name and ten-digit phone. Returns ID and one-time PIN display |
| POST | /members/{id}/reset | Replace PIN and invalidate prior sign-in |
| POST | /groups | Create with name and members array |
| POST | /groups/{id} | Replace name and members array |
| POST | /groups/{id}/delete | Delete the saved list only |
| POST | /rooms | Create an auction using the fields below |
| GET | /rooms/{token} | Viewer-filtered room. Host view needs host=true |
| POST | /rooms/{token}/join | Phone plus PIN or phone alone for approval |
| POST | /rooms/{token}/entry/{key}/{action} | Host uses approved or rejected. Waiting client uses check |
| POST | /rooms/{token}/bid | Integer amount and UUID key. Reuse the same key for retry |
| POST | /rooms/{token}/number | Optional draw number from 1 through 99 |
| POST | /rooms/{token}/control | Host action with UUID key and kind |
| POST | /rooms/{token}/expire | Immediately end link access |
| WS | /live/{token} | Room snapshot stream. Add host=true for the host |
| WS | /session | Revalidate host sessions away from a room |

## Create room example

```json
{
  "name": "Weekend auction",
  "pool": [1, 2],
  "value": 100000,
  "minimum": 5000,
  "step": 500,
  "seconds": 600,
  "keep": 30,
  "buffer": 15,
  "hidden": true
}
```

Use actual directory IDs. For a saved group include group_id and its exact membership. The server rejects changed groups. Amounts are whole rupees. The duration and buffer use seconds. The keep field uses minutes.

## Control bodies

Every action takes a fresh UUID key. Retry a given action with the same key. Send only the listed fields in addition to key and kind.

| kind | Additional fields |
| --- | --- |
| invite | members array of uninvited directory IDs |
| extend | seconds between 1 and 86,400 |
| settings | hidden boolean and buffer from 0 to 600 |
| reverse | bid_id and reason of 1 to 140 characters |
| finish | None |

A successful write is followed by a refreshed room snapshot. Reauthenticate on 401, check permission on 403 and refresh state on 409. Stop using the room on 410. Correct invalid fields on 422. Wait for the rate limit window on 429. Established sockets close with 4403 on revoked access or 4410 on expiry.
