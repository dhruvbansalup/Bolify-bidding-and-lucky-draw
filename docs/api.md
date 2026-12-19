# HTTP and WebSocket reference

Paths are same-origin. Send JSON for writes. All routes below start with /api. Cookies are HttpOnly. The web client also supplies X-Bolify-Session to reject stale tabs. Never log PINs, cookies, phone numbers or complete invite URLs.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /clock | Server time in Unix seconds as now for draw synchronization |
| GET | /home | Host setup state or signed-in dashboard with members, groups and unexpired rooms |
| POST | /host | Local setup with name, password and setup=true. Production requires terminal setup. Sign in with password only. |
| POST | /host/password | Current host session and current_password, new_password, confirm_password. Success revokes the host login. |
| GET | /history?q=term&page=1 | Host search by auction or group. Returns items, total and page_size including closed invitations. |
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
| POST | /rooms/{token}/bid | Confirm the amount against the reviewed leading bid |
| POST | /rooms/{token}/host-bid | Host only. Send the same confirmed offer plus member_id for an invited bidder. |
| POST | /rooms/{token}/stop | Stop bidding for yourself or, as host, a specified member |
| POST | /rooms/{token}/number | Optional draw number from 1 through 99 |
| POST | /rooms/{token}/control | Host action with UUID key and kind |
| POST | /rooms/{token}/expire | Immediately close the member link. Send cycle. Host history remains available. |
| POST | /rooms/{token}/delete | Completed records only. Send cycle, confirmed=true and the current host password in password. |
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

## Confirming bids and stopping participation

Send the full amount and a fresh UUID. The expected_bid_id field is required. Use null before the first valid bid, otherwise use the ID of the highest valid bid. Reuse the key only when retrying the same confirmed request.

```json
{"amount":7000,"key":"6c35acba-7e42-440b-9d97-147db0cbf123","expected_bid_id":null,"confirmed":true}
```

Host offers use the selected member’s revision. A stopped member must be restored before a new offer. The ledger includes via_host and attributes the amount to the selected bidder. The direct bid endpoint rejects member_id. A changed lead returns 409. Refresh the room and ask for confirmation again. Stopping requires `{"confirmed":true}` for members or `{"confirmed":true,"member_id":42}` for the host. Omit member_id when stopping your own bidding. The response contains ok, status and checked_out_at. Retrying returns the original timestamp. A snapshot exposes remaining and each pool entry’s checked_out, checked_out_at and checked_out_by fields. The final stop settles valid bids or starts a draw using the full pool. The previous /checkout route is supported for compatibility.

Use the stable token from the host dashboard for host requests. For member requests and links, use invitation from the current host snapshot. This changes when the host reopens an expired record. Never reuse an expired member link.

Include the current cycle in bid, stop, number, control, expire and delete requests. Include the affected participant’s revision on bid, stop and resume requests. Both counters start at zero. Older actions return 409 after a member is restored or an auction reopens. Refresh before reviewing another action.

Outside the API prefix, GET /healthz checks database access and returns 200 when ready or 503 on database failure.

## Control bodies

Every action takes a fresh UUID key. Retry a given action with the same key. Send only the listed fields in addition to cycle, key and kind.

| kind | Additional fields |
| --- | --- |
| invite | members array of uninvited directory IDs |
| extend | seconds between 1 and 86,400 |
| settings | hidden boolean and buffer from 0 to 600 |
| reverse | bid_id and reason of 1 to 140 characters |
| finish | None |
| start_draw | None. Available only during the two-minute LUCKY_DRAW countdown. Closes entries immediately. |
| resume | member_id, revision and confirmed=true. Restore one member while bidding is open. |
| reopen | seconds between 10 and 86,400 and confirmed=true. Restore all invitees and retain accepted bids. |

Draw times are Unix seconds. The draw object includes cutoff for number entry, spin_at for the wheel and release for the public round. Starting early can move that round forward. The seed commitment stays fixed. When the result arrives, use draw.reveal_at to display result.receipt.slot and announce the winner. The receipt slot is one-based.

A successful write is followed by a refreshed room snapshot. Reauthenticate on 401, check permission on 403 and refresh state on 409. Stop using the room on 410. Correct invalid fields on 422. Wait for the rate limit window on 429. Established sockets close with 4403 on revoked access or 4410 on expiry.
