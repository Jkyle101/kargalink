# Real SMS setup

Ehncor can use the free, open-source SMS Gateway for Android app in local-server mode. An Android phone with a working SIM must remain powered on and reachable. The mobile carrier may charge for SMS or require a text plan; the gateway software does not make carrier service free.

1. Install SMS Gateway for Android from https://docs.sms-gate.app/installation/ on the gateway phone. Allow SMS permissions, enable Local Server and start the service. Put the phone and Ehncor server on the same network. Note the local server URL, username and password displayed by the app.
2. Run `server/sms-migration.sql` and `server/secondary-phone-migration.sql` against the Ehncor database if upgrading an existing installation and those migrations have not already been applied. New installations using `server/schema.sql` already include the table.
3. Add `SMS_GATEWAY_URL`, `SMS_GATEWAY_USER`, `SMS_GATEWAY_PASSWORD`, and `SMS_WEBHOOK_SECRET` to the server's `.env`. Use the phone's local server address for the URL. Copy the signing key from the Android app's Settings > Webhooks into `SMS_WEBHOOK_SECRET`. Restart Ehncor after changes. Do not expose the local server or its credentials to the public internet.
4. Register four webhooks with the phone's local API: `sms:received`, `sms:sent`, `sms:delivered`, and `sms:failed`. Set each URL to the Ehncor callback `https://YOUR-REACHABLE-HOST/api/sms/webhook` and use a different ID for each. The callback must be reachable and trusted by the Android phone. The gateway documentation describes private-network certificates, ADB reverse forwarding and HTTPS tunnels: https://docs.sms-gate.app/features/webhooks/. For local API registration, send POST requests to `<phone-local-server-url>/webhooks` using its Basic Auth credentials and JSON such as `{"id":"ehncor-received","url":"https://YOUR-REACHABLE-HOST/api/sms/webhook","event":"sms:received"}`. Repeat for the other event names with unique IDs. If using the development API directly, include its port (default 3001) in the reachable callback URL.
5. Each driver must enter a primary mobile number and may add a second number during registration or in My profile. Philippine numbers may use 09... or +63... format. Both numbers must be unique to that driver. Assign a trip, open its SMS board, choose Send real SMS, select the contact number, and send a test message to the driver. The same conversation also shows in-app messages and simulated updates, labeled by type. In-app messages do not send SMS; the driver can reply in the app or by phone. The driver replies using their ordinary SMS app; replies from either registered number appear on their active trip's board. The board refreshes every 10 seconds. Replies received without exactly one matching driver and one active trip are stored but are not displayed on a trip board.

The gateway's response indicates that a message was queued, not that the carrier delivered it. Delivery depends on the phone, SIM, signal and carrier; delivery status callbacks depend on gateway and carrier support. If sending times out, check the gateway before retrying to avoid a duplicate.

### Sharing a driver's location in trip messages

A normal SMS does not include GPS coordinates. During an active trip, a driver can send `LOCATION 14.5995, 120.9842` from their uniquely registered phone number to the configured SMS gateway. Replace the example coordinates with the driver's latitude and longitude. The trip map shows the last received location and refreshes every 10 seconds. A driver can also share their location from the app; accepting a trip status update requests the browser location. Browser location requires permission and HTTPS (or localhost). These updates do not provide continuous tracking.

### Trip progress by SMS

From a uniquely registered driver phone, use the assigned trip's actual code:

| SMS | Result |
| --- | --- |
| `TRIP102 ACCEPT` | Acknowledge the assignment |
| `TRIP102 START` | Start the trip, or resume after a delay |
| `TRIP102 DELAY` | Report a delay while in transit |
| `TRIP102 ARRIVED` | Report arrival after transit or a delay |
| `TRIP102 DELIVERED` | Report delivery; await dispatcher verification |

Commands are case insensitive. Every status update requires an explicit Trip ID (for example, `TRIP102 START`), even when the driver has only one active trip. The sender must match exactly one driver's registered primary or secondary phone number, and that driver must be assigned to the specified trip. Missing, malformed, unknown, or another driver's Trip ID cannot change trip status or status history. `PICKED UP`, `DELAYED`, and `IN TRANSIT` remain supported as legacy aliases. Starting directly from Assigned is supported for existing drivers. Delivery requires starting the trip first; reporting arrival is optional.

The system automatically replies to incoming messages from a uniquely registered driver, with an acknowledgment, rejection reason, location result, or ordinary-message receipt. Unknown or shared numbers are logged without automatically replying. Duplicate incoming webhook IDs produce neither duplicate status changes nor duplicate replies. Free text does not change trip status.

Automatic replies are saved as Pending before sending. A background worker submits them when the gateway is configured and reachable. Gateway rejection is recorded as Failed; an uncertain network outcome is recorded as Unknown. Such sends are not automatically retried, to avoid duplicate carrier messages. If the process stops while a message is Submitting, check the gateway before any manual resend. Delivery receipts update the outgoing history; a late sent callback cannot overwrite a delivered receipt.

Dispatcher workspaces show delivery alerts and refresh every 10 seconds. Open the trip, review the delivery, and select **Verify delivery and create billing record**. Verification closes the trip and atomically creates one billing record. Office staff then prepare the invoice. A reported delivery releases the driver and vehicle for another assignment, while the delivery remains pending verification. Operations cannot edit or delete a trip awaiting verification or a trip with a billing record.

**SMS history** provides paginated incoming/outgoing history, including unmatched numbers, automatic replies, send failures, and in-app entries. **Reports** provides creation-date filters, completed deliveries, delay events, on-time rates, average delivery duration, and CSV export. Timing uses the driver's delivery report rather than the time the dispatcher verifies it. Historical deliveries without timing events are excluded from timing metrics.
