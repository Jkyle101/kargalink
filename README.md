# Ehncor

A local dispatch workspace built with React, Express, Node.js and MySQL. Trips, assignment notices, simulated driver messages and activity history persist in MySQL.

## Setup

1. Start MySQL in XAMPP (or use another MySQL server).
2. Import `server/schema.sql` using phpMyAdmin, or run `mysql -u root < server/schema.sql`. The script creates the `kargalink` database and seeds four trucks; role accounts are created by the API on startup. If you use a different database name, create it and import the tables after changing the database name in the SQL file.
3. Copy `.env.example` to `.env` and adjust the database credentials if needed.
4. For an existing installation, import `server/auth-migration.sql` into the `kargalink` database to add account and session tables without changing trip data. Fresh installs get these tables from `schema.sql`.
5. If your existing `users` table predates roles, import `server/roles-migration.sql` once. Existing accounts become drivers. For a new database or one created with the updated auth migration, skip this step.
6. For an existing installation, import `server/driver-accounts-migration.sql` once after the role migration. This creates a separate driver record for each existing driver account; existing seeded records and their trip history remain unchanged. To link an account to an existing driver record instead, have an administrator move its `user_id` to that record in MySQL (clear it from the new record first).
7. For an existing installation, import `server/driver-vehicle-migration.sql` once to add driver vehicle details. Existing drivers will be prompted to complete them when they sign in.
8. For an existing installation, import `server/driver-selfie-migration.sql` once. Drivers must add a selfie when registering or completing their profile.
9. The server creates default admin, dispatcher, driver, and office staff accounts on startup. See the default accounts below. Set each role?s email and password in `.env` before first startup to customize them.
10. Run `npm install`, then `npm run dev`. Open the Vite URL printed in the terminal (usually http://localhost:5173).

For a production-style local run, execute `npm run build` and `npm start`, then open http://localhost:3001. Node 20.19+ or 22.12+ is recommended.

Default accounts are created only when their configured email is unused. Existing names, roles, and passwords are preserved on restart. If an email belongs to another role, startup logs a warning and leaves it unchanged.

| Role | Email | Password | Environment prefix |
| --- | --- | --- | --- |
| Admin | admin@kargalink.local | KargaLinkAdmin123! | ADMIN |
| Dispatcher | dispatcher@kargalink.local | KargaLinkDispatcher123! | DISPATCHER |
| Driver | driver@kargalink.local | KargaLinkDriver123! | DRIVER |
| Office staff | office@kargalink.local | KargaLinkOffice123! | OFFICE_STAFF |

Use the prefix with `_EMAIL` and `_PASSWORD` to configure each account. The driver has a linked driver record and completes their phone, vehicle information, and selfie on first sign-in. No placeholder selfie is created.

To remove the four retired sample drivers on an existing installation, run `npm run migrate:accounts` after the fleet migration. This takes a database backup and removes only matching unused samples without linked users, trips, messages, or saved truck assignments. Samples with history remain intact. New installations no longer create these sample drivers.

## Office staff and billing

For an existing database, import `server/billing-migration.sql` into the configured database before restarting the API. This adds the `office_staff` role and invoice table without changing existing trips or accounts. Fresh installations include these in `server/schema.sql`.

Admins can create office staff accounts under **Manage users → Add user → Office staff**. Office staff sign in to a dedicated billing workspace. Admins can use **Billing** in the sidebar. Drivers and dispatchers cannot access invoices; office staff cannot manage trips or users.

The driver reports delivery first. A dispatcher or admin reviews the trip and selects **Verify delivery and create billing record**. Verification closes the trip and creates one billing record atomically. The trip then appears in **Ready for billing**. In Billing, select **Prepare invoice**, fill in the customer, dates, charges, payment information, remarks, and signatories, then save. The printable invoice has a unique invoice number, PHP amounts, editable VAT rate (default 12%), and calculated totals and balance. POD is a text reference, not a file attachment. Signatory names are printed fields; dispatcher delivery verification is recorded separately with the user and timestamp.

When upgrading, run `node server/migrate-workflow.js` from the project root after the existing billing migration. This backs up the configured database to `~/.kargalink-backups` before applying the repeatable `server/workflow-migration.sql`. Set `MYSQLDUMP_PATH` if mysqldump is not at the default XAMPP path on Windows or on PATH on other systems. Restart the API after upgrading. Existing Delivered trips are preserved and receive billing records; existing invoices remain unchanged. Fresh installations include the workflow tables in `schema.sql`.

Dispatchers and admins have **Reports** and **SMS history** pages. Driver delivery reports produce persistent dashboard alerts until verification. See [SMS setup](SMS_SETUP.md) for supported commands, automatic replies, gateway configuration, and report definitions.

Saved invoices can be reopened and updated by office staff or admins. A trip has one invoice; its driver, vehicle, and route are captured when the invoice is created. Trips with invoices cannot be edited or deleted. Concurrent edits are detected; reopen an invoice after a conflict. **Print / Save PDF** becomes available after saving and uses the browser print dialog. Charges and payment records persist in MySQL; this feature does not send invoices or collect payments.

Run `node --test server/billing.test.js` to check totals, validation, access control, delivery handoff, saved snapshots, and conflicting saves. The integration test creates and removes a separate `kargalink_billing_test_<pid>` database using the configured MySQL credentials and uses local port 3098.

## Driver availability, incidents, and monitoring

For existing installations, run `npm run migrate:safety` after the workflow migration, then restart the API. The runner takes a full database backup in `~/.kargalink-backups` before creating the new tables. The migration is additive and safe to repeat. Fresh databases include these tables in `server/schema.sql`.

**Operations monitoring** appears on the dispatch dashboard and My trips. Drivers see their own monitoring panel and availability setting. Drivers and dispatch can mark a driver unavailable; the setting persists after a trip ends. Active assignments display **On trip** first. Manually unavailable drivers are excluded from assignment choices and rejected by the assignment API. Availability changes and assignments lock the same driver record to prevent conflicting updates.

The panel refreshes every 30 seconds while open. Active and queued trips are **Overdue** after their deadline, **At risk** within 60 minutes of the deadline or when marked delayed, and otherwise **On schedule**. Delivery-reported and completed trips are excluded. Warnings use the database clock and local DATETIME deadlines; configure the database and trip-entry devices for the same local timezone. At-risk warnings use deadlines and reported delays, not predicted travel times. An assignment still in Assigned status after 15 minutes is flagged as not accepted; ACCEPT or START clears it. The timer starts at the assignment history entry, falling back to trip creation for legacy records without assignment history. Last real incoming SMS, in-app, and simulator update times are displayed separately.

Open a trip's SMS board to submit a **Breakdown**, **Accident**, **Incident**, or **Cargo damage** report. Reports record severity, location, description, affected cargo, reporter, and time. Cargo damage requires affected cargo details. Attach up to two JPEG, PNG, or WebP images, each up to 250 KB. Evidence is accessible only to dispatch/admin and the assigned driver. Dispatch/admin can resolve a report with a required resolution note; the resolver and time remain recorded. Drivers can view and submit only their own trip reports. Reports may also be submitted after delivery when damage is discovered. Trips with reports cannot be deleted.

Open reports appear as dashboard alerts and in the incident and damage register, including resolved history. These monitoring alerts are displayed in the application; they do not send automatic SMS. `npm test` includes isolated database checks for permissions, validation, evidence access, monitoring, assignment conflicts, and repeatable migrations.

## CORS configuration

The API allows credentialed requests from `http://localhost:5173` by default. Set `CORS_ORIGINS` to a comma-separated list of exact frontend origins (including scheme and port) for other deployments, and restart the server. Requests without an Origin header are unaffected.

The Vite development proxy and the production server use same-origin requests by default. To call the API from a separate origin, set `VITE_API_URL` to the API origin before starting Vite or building the client. For a frontend on a different site, serve both over HTTPS and set `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true` on the server. Browser third-party cookie policies may still block cross-site sessions.

## Using the simulator

Create a trip, open it on My trips, and assign an available driver and truck. On the SMS simulator page select the assigned trip, then choose an available driver update. The simulator sends the trip code and update on behalf of the assigned driver. Delivery requires pickup first; delay is available after pickup, and a delayed trip can be resumed to return it to In transit. Delivery releases the driver and truck for another assignment. The log contains incoming messages, assignment notices, and acknowledgments, including rejection reasons.

Public registration requires a selfie, full name, vehicle type, make and model, and plate number, and creates a driver account and linked driver record. Existing and admin-created drivers enter these details when they sign in. Admins can assign a truck to a driver before trip creation under Manage trucks. Trip assignment uses that saved truck, or the driver profile vehicle when no truck has been assigned. Admins have a team overview and can create, view, edit, and delete driver and dispatcher accounts from Manage users. Account roles are fixed when created. Password resets sign the user out of all sessions. Drivers with active trips cannot be deleted; when a deleted driver has trip or message history, their driver record remains available in the simulator to preserve that history. Dispatchers manage trips and assignments from My trips and have access to the SMS simulator. Drivers can access only their assigned trips and update trip progress, but cannot create, assign, edit, or delete trips. Drivers see only their own trips and messages and can report pickup, delay, and delivery from My trips or the SMS simulator. From either simulator, open the trip conversation to exchange custom in-app messages with dispatch. The trip conversation also shows simulated updates and real SMS. In-app messages and simulated updates do not send real SMS; dispatch can explicitly select real SMS when the gateway is configured. They can update their full name and vehicle information on My profile. The default driver account has its own linked driver record. Sessions last seven days; signing out revokes the current session. Passwords are stored as salted scrypt hashes.

The simulator and in-app chat do not send real SMS. Configured gateway messages and automatic replies do send real SMS; see [SMS setup](SMS_SETUP.md). For public deployment, use HTTPS, set `COOKIE_SECURE=true`, and add login rate limiting.

## Map pins

For an existing database, import `server/trip-map-migration.sql` once before creating trips. In the trip form, choose each location on the map or search for a place, then add any address details needed by the driver. Pins are optional and saved with the trip; trip details and the driver dashboard link to the saved coordinates. The map uses OpenStreetMap tiles and Nominatim search, which require an internet connection and are subject to their usage policies.

For existing databases, import `server/driver-location-cargo-migration.sql` once to enable driver location and longer cargo descriptions. Drivers can use **Update my location** on their dashboard to share a one-time location with dispatch. Location access requires browser permission and HTTPS or localhost; a plain HTTP LAN address will generally not work. Dispatch suggests the nearest available driver who shared a location in the last 30 minutes, measured in straight-line distance from the pickup pin. Drivers without a recent location can still be selected manually.

## Docker

Install Docker Desktop (including Docker Compose), then run from the project directory:

```sh
docker compose up --build -d
```

Open http://localhost:3001. Compose builds the frontend and API into one container and starts a separate MySQL container. The first startup initializes the `kargalink` database using `server/schema.sql`; database data persists in the `mysql_data` Docker volume. Docker uses its own database, separate from XAMPP. To stop the containers, run `docker compose down`; this keeps the database volume. To see logs, run `docker compose logs -f app`.

For a local installation, Compose defaults to the admin credentials listed above. Before the first startup, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in a root `.env` file to choose the initial administrator. You can also set `MYSQL_ROOT_PASSWORD`, `MYSQL_APP_PASSWORD`, and `APP_PORT` (default `3001`) in that file. Compose uses `MYSQL_APP_PASSWORD` for both the database user and app connection; the `DB_*` settings used by a non-Docker setup do not configure the Compose database. Changing database passwords after the volume is initialized does not change MySQL's stored credentials. The SQL initialization script and admin creation run only for a fresh database or a missing admin account, respectively.

SMS gateway and cookie settings can also be supplied in `.env`; see `.env.example` and [SMS setup](SMS_SETUP.md). `SMS_GATEWAY_URL` must be reachable from the app container, so `localhost` refers to the container itself. The Docker setup serves the frontend and API from the same origin; `VITE_API_URL` is not needed.

## Truck management

For existing installations, run `npm run migrate:fleet` and restart the API. The migration backs up the database and adds a repeatable truck assignment table. Fresh installations include it in `schema.sql`.

Admins can open **Manage trucks**, add a plate and model, and save a rider assignment before any trip exists. Each truck and rider can have one standing assignment. Unassign a rider before moving them to another truck. Active trips prevent changes to the truck or rider assignment. Trip assignment automatically uses the saved truck, falling back to complete profile vehicle details when no truck is assigned; a truck reserved for another rider cannot be used. Standing assignments persist after delivery and are independent of driver profile edits.
