# Real SMS setup

Ehncor can use the free, open-source SMS Gateway for Android app in local-server mode. An Android phone with a working SIM must remain powered on and reachable. The mobile carrier may charge for SMS or require a text plan; the gateway software does not make carrier service free.

The **SMS simulator** works without this setup, but it does not send messages to a phone. Follow this guide when you want real text messages.

**Compatibility check:** Ehncor currently sends messages to `/messages` using a `message` field. The gateway's current [Local Server examples](https://docs.sms-gate.app/getting-started/local-server/) use `/message` and `textMessage.text`. Compatibility with the latest release has not been verified. Have the maintainer check the installed gateway's `/docs` page before relying on real SMS; an integration update may be needed. The steps below configure the connection and incoming replies, but do not change Ehncor's sending code.

## What you need

- Ehncor already running, using the [README setup instructions](README.md).
- An Android phone to keep with the dispatch computer. This is the **gateway phone**: its SIM number sends the messages and receives driver replies.
- A working SIM with signal and enough SMS credit or a text plan.
- A separate driver phone and number for testing. Drivers can use their normal SMS app.
- A USB cable that supports data transfer for the Windows setup below.

## 1. Download and install the phone app

1. On the gateway phone, open the [official SMS Gateway installation guide](https://docs.sms-gate.app/installation/).
2. Use its [official releases download page](https://github.com/capcom6/android-sms-gateway/releases) to download the Android **APK** installer. Choose the standard build.
3. Open the downloaded APK and follow the installation prompts. If Android asks, allow this installation source for the browser or file manager you used, then turn that permission off afterward.
4. Open **SMS Gateway** and grant its SMS permissions, including receiving SMS. Allow SIM access if requested.
5. On the Home screen, enable **Local Server** and tap **Start Service**.
6. Note the local server port (usually **8080**), username, and password shown by the app. Follow the [Local Server guide](https://docs.sms-gate.app/getting-started/local-server/) if your screen differs.

Keep this phone powered on with its gateway service running whenever SMS is needed.

## 2. Connect the gateway phone by USB (Windows)

This setup connects the phone and app in both directions over USB. It avoids needing an HTTPS address for the callback during a local test. Use this section with Ehncor running directly on Windows through Node.js.

1. Download **SDK Platform-Tools for Windows** from the [official Android download page](https://developer.android.com/tools/releases/platform-tools). This includes **ADB**, the tool used to connect the phone. Android Studio is not required.
2. Right-click the downloaded ZIP and choose **Extract All**. Put the extracted `platform-tools` folder at `C:\platform-tools`, so it contains `C:\platform-tools\adb.exe`.
3. On the phone, open **Settings > About phone**, find **Build number**, and tap it seven times. Then open **Developer options** and enable **USB debugging**. Menu locations vary; see the [official Android instructions](https://developer.android.com/studio/debug/dev-options).
4. Connect the phone by USB. Unlock it and approve **Allow USB debugging** for your own computer.
5. Open a new PowerShell window or VS Code terminal and run:

```powershell
cd C:\platform-tools
.\adb.exe devices
```

Your phone should be listed with the word **device**. If it says **unauthorized**, approve the prompt on the phone. Connect only the gateway phone for these commands.

Next, run:

```powershell
.\adb.exe forward tcp:8080 tcp:8080
.\adb.exe reverse tcp:3001 tcp:3001
```

The first command lets Ehncor contact the phone through `http://127.0.0.1:8080`. The second lets the phone send replies to Ehncor through `http://127.0.0.1:3001`. If the gateway or Ehncor uses a different port, adjust both sides of the matching command and the addresses below. See the [ADB guide](https://developer.android.com/tools/adb) for connection help.

Re-run these two commands after reconnecting or restarting the phone. Keep the USB cable connected while using this setup.

## 3. Add the SMS settings to Ehncor

1. Open the project's `.env` file in VS Code or Notepad.
2. Find the SMS settings and fill them in as follows. Replace the example username and password with the values displayed on the gateway phone:

```ini
SMS_GATEWAY_URL=http://127.0.0.1:8080
SMS_GATEWAY_USER=YOUR_GATEWAY_USERNAME
SMS_GATEWAY_PASSWORD=YOUR_GATEWAY_PASSWORD
SMS_GATEWAY_PHONE=YOUR_GATEWAY_SIM_NUMBER
SMS_WEBHOOK_SECRET=YOUR_PHONE_SIGNING_KEY
```

3. Set `SMS_GATEWAY_PHONE` to the gateway SIM's number, such as `+639171234567`, to enable **Open phone SMS** for drivers in trip chat. On the phone, open **Settings > Webhooks > Signing Key** and copy that exact key into `SMS_WEBHOOK_SECRET`. The key lets Ehncor check that callbacks came from the phone.
4. Save `.env`. Stop Ehncor with **Ctrl+C** in its terminal and start it again with `npm run dev` (or your usual start command).

For an older database only, import `server/sms-migration.sql` and `server/secondary-phone-migration.sql` if they have not already been applied. New installations using `server/schema.sql` already include these changes. See the [README upgrade notes](README.md#upgrading-an-existing-installation) before changing an existing database.

## 4. Enable incoming replies and delivery updates

A **webhook** tells the phone where to send incoming messages and delivery updates. Ehncor listens at `/api/sms/webhook` on its API port, normally **3001**. The browser's development port **5173** is not used for this USB callback.

With the USB connection above, open a separate PowerShell terminal. Paste this block. Enter the phone's Local Server username and password when prompted, rather than your Ehncor sign-in details.

```powershell
$smsGatewayBase = 'http://127.0.0.1:8080'
$smsCallbackUrl = 'http://127.0.0.1:3001/api/sms/webhook'
$smsCredentials = Get-Credential -Message 'Enter the SMS Gateway Local Server credentials'
$smsAuthText = $smsCredentials.UserName + ':' + $smsCredentials.GetNetworkCredential().Password
$smsHeaders = @{ Authorization = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($smsAuthText)) }
$smsEvents = @('sms:received', 'sms:sent', 'sms:delivered', 'sms:failed')

foreach ($smsEvent in $smsEvents) {
    $smsBody = @{
        id = 'ehncor-' + $smsEvent.Replace(':', '-')
        url = $smsCallbackUrl
        event = $smsEvent
    } | ConvertTo-Json
    Invoke-RestMethod -Method Post -Uri ($smsGatewayBase + '/webhooks') -Headers $smsHeaders -ContentType 'application/json' -Body $smsBody
}

Invoke-RestMethod -Method Get -Uri ($smsGatewayBase + '/webhooks') -Headers $smsHeaders
```

Check the returned list for all four events and the callback URL. Run registration once; if an ID already exists, inspect its saved URL before trying again. The phone also lists registrations under **Settings > Webhooks > Registered webhooks**. Keep credentials private and close this terminal when finished. The [official webhook guide](https://docs.sms-gate.app/features/webhooks/) explains registration and signing.

### Using Wi-Fi or Docker instead

For Wi-Fi, put the gateway phone and Ehncor computer on the same network and set `SMS_GATEWAY_URL` to the phone's reachable Local Server address. The phone also needs a reachable callback address for Ehncor. The standard gateway build requires HTTPS for callbacks except `http://127.0.0.1`; an ordinary `http://192.168...:3001` callback will not work with it. Use a trusted HTTPS endpoint or follow the gateway's [local-network webhook options](https://docs.sms-gate.app/features/webhooks/#local-network-solutions). Do not expose the phone's Local Server credentials to the public internet.

With Docker, `127.0.0.1` inside the app container refers to the container, so the Windows USB instructions above do not apply unchanged. Configure a gateway address reachable from the container and a callback address reachable from the phone. Restart the container after editing `.env` with `docker compose up -d --force-recreate app`.

## 5. Send a test message and reply

1. As the driver, save the driver's own mobile number under **My profile**. Philippine numbers can use `09...` or `+63...`. An optional second number must also belong only to that driver. Do not enter the gateway SIM number as the driver's number.
2. As admin or dispatcher, create a test trip and assign that driver. Keep it active during testing.
3. Open the trip conversation, choose **Send real SMS**, select the driver's contact number, and send a short message such as **SMS setup test**.
4. Check that the driver's phone receives it from the gateway SIM number.
5. From the driver's normal SMS app, reply to the gateway number with **Test reply**. Within the conversation's next refresh (about 10 seconds), it should appear in Ehncor. A normal text reply does not change trip status.
6. Try a progress command using the trip's actual code, such as `TRIP102 ACCEPT`. Confirm the trip updates and an automatic acknowledgment reaches the driver.

Replies need exactly one matching driver and one active trip to appear on that trip's board. Check **SMS history** for unmatched messages.

## Common SMS problems

| Problem | What to check |
| --- | --- |
| Gateway is not configured | Fill in the gateway URL, username, and password in `.env`, then restart Ehncor. |
| Gateway cannot be reached | Check that the phone's service is running. For USB, check `adb devices`, the cable, and both forwarding commands. For Wi-Fi, check the address and network. |
| Gateway rejects the password | Use the phone's Local Server credentials, not an Ehncor account. |
| Gateway returns 404 or rejects the message format | This Ehncor version sends `POST /messages` with a `message` field. Current gateway examples use `POST /message` with `textMessage.text`. Check the installed gateway's API at its `/docs` page. If it does not support Ehncor's request, a maintainer must update the integration before real sending can work; changing the base URL alone does not fix the request format. |
| Sending works but replies do not appear | Check the `sms:received` webhook URL, signing key, receiving-SMS permission, and driver's saved number and active trip. |
| Callback says Invalid webhook signature | Copy the phone's Signing Key again, restart Ehncor, and check that the computer and phone clocks are correct. Ehncor rejects timestamps more than five minutes away. |
| Delivery stays Queued or Sent | Check delivery webhooks and the phone's signal/SIM. Carrier delivery receipts are not always available. |
| Send timed out or status is Unknown | Check the gateway and driver's phone before retrying, to avoid sending the same SMS twice. |

These instructions describe the setup; they do not confirm compatibility with a particular phone or gateway release. Complete the send-and-reply test before using it for deliveries.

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
