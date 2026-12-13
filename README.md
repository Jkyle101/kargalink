# Ehncor

Ehncor helps delivery teams create trips, assign drivers, follow delivery progress, exchange messages, and prepare invoices. The project folder and database are named **kargalink**.

You use the app in a browser. Your accounts, trips, messages, and invoices are saved in a database on the computer running the app.

- [First-time setup](#first-time-setup-windows-and-xampp)
- [Sign in](#sign-in)
- [Create and complete your first trip](#create-and-complete-your-first-trip)
- [Other everyday tasks](#other-everyday-tasks)
- [Start and stop the app](#start-and-stop-the-app)
- [Common problems](#common-problems)
- [Set up real SMS](#set-up-real-sms-optional)
- [Technical setup and upgrades](#technical-setup-and-upgrades)

## First-time setup (Windows and XAMPP)

These steps are for a **new installation on your own computer**. If you already have saved work, use the [upgrade notes](#upgrading-an-existing-installation) instead of importing the setup file again.

### 1. Get the tools ready

For this setup, install **Node.js and XAMPP**. The tools below link to their official download pages, where you can choose the Windows installer.

| Tool | Download | What you use it for |
| --- | --- | --- |
| Node.js and npm | [Download Node.js](https://nodejs.org/en/download) | Run the app and install its packages. npm is included. |
| XAMPP | [Download XAMPP for Windows](https://www.apachefriends.org/download.html) | Run the database and open phpMyAdmin to import or back up saved data. |
| Visual Studio Code (optional) | [Download VS Code](https://code.visualstudio.com/download) | Open the project folder, edit settings, and run commands in one window. |
| PowerShell, File Explorer, and Notepad | Already included with Windows | Enter commands, manage project files, and edit settings. |
| Browser | Use your installed browser, such as Edge | Open the app and phpMyAdmin. |

**Install Node.js**

1. Open the [Node.js download page](https://nodejs.org/en/download) and choose a version marked **LTS** (the long-term support release).
2. Select **Windows** and download the **Windows Installer (.msi)** for your computer. Most Intel/AMD computers use **x64**; Windows on ARM uses **ARM64**. Check **Settings > System > About > System type** if unsure.
3. Open the downloaded installer. Accept the license and keep the default installation options, including **npm** and **Add to PATH** if shown. Click **Install**, then **Finish**.
4. Close any open terminals. Open the Start menu, search for **PowerShell**, and open it.
5. Enter these commands one at a time:

```powershell
node --version
npm.cmd --version
```

Both should print a version number. This project needs Node.js 20.19+ or 22.12+; choose a currently supported LTS release for a new installation. You will use npm later to install packages and start the app.

**Install XAMPP**

1. Open the [XAMPP download page](https://www.apachefriends.org/download.html). Under **XAMPP for Windows**, choose a **Download (64 bit)** installer.
2. Open the downloaded installer and approve the Windows permission prompt if asked.
3. Keep **Apache**, **MySQL**, and **phpMyAdmin** selected. Keeping all the default components is also fine.
4. Use `C:\xampp` as the installation folder so the paths in this guide match your computer. Click **Next** through the remaining setup screens and wait for installation to finish.
5. Click **Finish** and open **XAMPP Control Panel**. You can find it again through the Start menu or `C:\xampp\xampp-control.exe`.

phpMyAdmin is included in XAMPP; you do not need to download it separately. XAMPP supplies MariaDB under the **MySQL** button. Use that button throughout this guide. See the [official Windows FAQ](https://www.apachefriends.org/faq_windows.html) for installation help.

**Prepare the project files and built-in tools**

1. If you received the project as a ZIP file, right-click it and choose **Extract All**. Work from the extracted folder, not inside the ZIP.
2. Place the folder at `C:\xampp\htdocs\kargalink`, or use your own location. It should contain `package.json`, `.env.example`, and the `server` and `client` folders directly inside it.
3. To edit a settings file, right-click it and choose **Open with > Notepad**. Save with **Ctrl+S**.
4. To enter commands, open **PowerShell** from the Start menu. Type or paste each command and press **Enter**. Use the `cd` command in step 5 below to select the project folder first. If your path contains spaces, put it in double quotes.

You can use your existing browser to open the addresses in this guide. Notepad is enough for editing settings; you can also use VS Code as explained below.

**Install and use Visual Studio Code (optional)**

1. Open the [VS Code download page](https://code.visualstudio.com/download). Under **Windows**, choose **User Installer** for your computer: **x64** for most Intel/AMD computers or **Arm64** for Windows on ARM.
2. Open the downloaded installer, accept the license, and keep the default installation folder. Keep **Add to PATH** selected if shown, then click **Install** and **Finish**. See the [official Windows installation guide](https://code.visualstudio.com/docs/setup/windows) if needed.
3. Open **Visual Studio Code** from the Start menu.
4. Choose **File > Open Folder**, select `C:\xampp\htdocs\kargalink` (or your project location), and click **Select Folder**. If asked about workspace trust, trust the folder only if you trust the project files you received.
5. The left **Explorer** panel lists the project files. Click `.env.example` to view the sample settings. To create your settings file, right-click it, choose **Copy**, right-click an empty area in the Explorer, choose **Paste**, and rename the copy to `.env`. If `.env` already exists, open that file instead. Edit the connection details in step 4 below and press **Ctrl+S** to save.
6. Choose **Terminal > New Terminal**. A command area opens at the bottom, normally already in the project folder. Use it for the commands in this guide. See the [official terminal guide](https://code.visualstudio.com/docs/terminal/basics) for more help.
7. When you reach step 5 below, run `npm install`, wait for it to finish, then run `npm run dev` in that terminal. Open the Local address shown in your browser. Keep VS Code and its terminal open while the app runs; press **Ctrl+C** in the terminal to stop it.

VS Code is optional. No extensions are required for these setup steps. You still need Node.js and XAMPP when following this installation method.

An internet connection is needed to install the app's packages and use maps or place searches. Real text messages need a separate, optional setup.

### 2. Start the database

1. Open **XAMPP Control Panel**.
2. Click **Start** beside **MySQL**.
3. Click **Start** beside **Apache** so you can open phpMyAdmin.
4. In your browser, open <http://localhost/phpmyadmin>.

Apache is used here for phpMyAdmin. The app itself runs through Node.js, so opening `http://localhost/kargalink` will not start it.

### 3. Create the app's database

1. On the phpMyAdmin home page, click **Import**.
2. Click **Choose File** and select `server/schema.sql` inside the project folder.
3. Leave the other settings as they are and click **Import** or **Go** at the bottom.
4. Wait for the success message. You should see **kargalink** in the left sidebar.

This creates all the tables needed for a new installation and adds four sample trucks. New installations do not need the separate migration files.

### 4. Set the connection details

1. Open the project folder in File Explorer.
2. Turn on **View > Show > File name extensions** if extensions are hidden.
3. Copy `.env.example` in the same folder and rename the copy to `.env`. If `.env` already exists, edit that file instead.
4. Open `.env` in Notepad or VS Code. Make sure it is not saved as `.env.txt`.

For a standard XAMPP setup, these settings usually work:

```ini
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=kargalink
PORT=3001
```

If your MySQL account has a password, enter it after `DB_PASSWORD=`. If MySQL uses a different port, update `DB_PORT` too. Leave the other settings from `.env.example` in place.

The account settings, such as `ADMIN_EMAIL` and `ADMIN_PASSWORD`, choose the initial sign-in details. Set them before the first start if you want your own details. Keep `.env` private because it contains passwords.

### 5. Install and open the app

Open **PowerShell**, **Terminal**, or **Terminal > New Terminal** in VS Code. Enter each command below, pressing Enter after each one. Change the folder path if you saved the project somewhere else.

```powershell
cd C:\xampp\htdocs\kargalink
npm install
npm run dev
```

`npm install` downloads the packages the app needs. Wait for it to finish before entering `npm run dev`.

Keep the terminal open. Open the **Local** address printed in it, usually <http://localhost:5173>. You should see the Ehncor sign-in page. If the terminal shows a different port, use that address.

## Sign in

If you kept the settings in `.env.example`, use one of these accounts:

| Account | Email | Password | What it can do |
| --- | --- | --- | --- |
| Admin | admin@kargalink.local | KargaLinkAdmin123! | Manage the team, trucks, trips, and billing |
| Dispatcher | dispatcher@kargalink.local | KargaLinkDispatcher123! | Create and assign trips, monitor deliveries, and message drivers |
| Driver | driver@kargalink.local | KargaLinkDriver123! | View assigned trips and report progress |
| Office staff | office@kargalink.local | KargaLinkOffice123! | Prepare and print invoices, review trip and SMS history, and export delivery reports |

Start with **Admin** to set up your team. These are shared starter credentials for local setup; choose private passwords before using the app for real work.

Accounts are created when the app starts and their configured email is unused. Changing a password in `.env` later does **not** change an existing account's password. An admin can reset driver, dispatcher, and office staff passwords in **Manage users**. A reset signs that user out of all sessions.

New drivers can also choose **Create an account** on the sign-in page. Other team accounts are created by an admin.

## Create and complete your first trip

You can try the complete process without a phone or SMS service.

### 1. Prepare a driver

1. Sign in as the starter **Driver**, or create one through **Admin > Manage users > Add user** and then sign in as that driver.
2. Complete the contact number, vehicle type, make and model, plate number, and selfie when prompted. A second contact number is optional.
3. Use a clear JPEG, PNG, or WebP selfie up to **2 MB**.
4. Sign out and sign back in as **Admin** or **Dispatcher**.

Drivers need complete profiles before they can receive assignments.

### 2. Create and assign a trip

1. Open **My trips** and click **Create trip**.
2. Enter the customer, caller, scheduled trip date and time, pickup location, destination, cargo details, and delivery deadline.
3. If helpful, use **Choose on map** to place pickup and destination pins. Pins are optional.
4. Save the trip. KargaLink assigns a booking number and a trip ticket, such as `BK-000123` and `TT-000123`. The trip appears as **Queued**, meaning it is waiting for a driver.
5. Click the queued trip, select an available driver, and click **Assign trip**.

The app uses the truck saved for that driver in **Manage trucks**, or the vehicle details in the driver's profile when no truck is assigned. Unavailable drivers and drivers already on active trips cannot receive another assignment.

### 3. Try the delivery updates

1. Open **SMS simulator**, select an assigned trip, and choose **Open chat**.
2. Select **ACCEPT** to fill the message, or type the trip code followed by **ACCEPT**. Choose **Send SMS** to see the simulated message and dispatch reply in the chat.
3. Repeat with **START** when the journey begins.
4. Optionally send **DELAY** to report a delay, then **START** to resume. **ARRIVED** reports arrival.
5. Send **DELIVERED** when the delivery is finished.

Only updates allowed for the current stage are offered. Start the trip before reporting delivery. Drivers can also report progress from their own **My trips** page.

The simulator changes saved trip progress and adds entries to the message log. **It does not send real text messages.**

### 4. Verify delivery

1. As **Admin** or **Dispatcher**, open the delivery alert or the trip in **My trips**.
2. Review the delivery and click **Verify delivery and create billing record**.
3. Confirm when asked.

The driver's update first changes the status to **Delivery reported**. Verification changes it to **Delivered** and makes it ready for billing. The driver and vehicle become available when delivery is reported, before verification.

### 5. Prepare an invoice

1. Sign in as **Office staff**, or open **Billing** as an admin.
2. Find the trip under **Ready for billing** and choose **Prepare invoice**.
3. Review the booking number, trip ticket, scheduled time, customer, caller, driver, and vehicle details copied from the trip. Complete every invoice field, including company and customer details, charges, payment information, proof of delivery reference, remarks, and signatories.
4. Save the completed invoice. Use **Print / Save PDF** and choose a printer or **Save as PDF** in the browser dialog. Older invoices with missing details open for completion and keep their invoice number.

The app calculates totals and the balance in Philippine pesos. The editable VAT rate starts at 12%. Saved invoices can be reopened and updated; each trip has one invoice. Payment details are records only: the app does not collect money or send invoices to customers. Proof of delivery (POD) is a text reference rather than an uploaded file.

## Other everyday tasks

| Task | Where to go and what to do |
| --- | --- |
| Manage team accounts | As admin, open **Manage users** to add, edit, or delete accounts. An account's role cannot be changed after creation. Drivers with active trips cannot be deleted. |
| Manage trucks | As admin, open **Manage trucks**, choose **Add truck**, and enter the plate, make and model, vehicle type, and size or fleet code (for example, 10F or 14F). Use **Edit details** to complete existing trucks. Select a rider and click **Save assignment**. Unassign them before moving them to another truck. Active trips prevent assignment changes. |
| Edit a driver's details | As driver, open **My profile** to update the name, contact numbers, vehicle information, and selfie. |
| Exchange messages | Open an assigned trip's conversation and send an in-app message to dispatch or the driver. These messages do not send text messages to a phone. |
| Send real text messages | Follow [SMS_SETUP.md](SMS_SETUP.md) first. Dispatch can then choose **Send real SMS** in a trip conversation. An Android gateway phone and working SIM are required; carrier charges may apply. |
| Track driver locations | Sign in as a driver, allow browser location access, and keep the driver workspace visible. KargaLink sends the position about every 15 seconds over HTTPS or localhost. Dispatch can open the trip map or look up the last location under **Operations monitoring → Driver availability**. |
| Mark a driver unavailable | Use the availability setting on the driver dashboard or in dispatch monitoring. Unavailable drivers cannot be assigned. This setting stays in place after a trip ends. |
| Check delays and problems | Open **Operations monitoring** for overdue trips, trips at risk, unaccepted assignments, and incident reports. Warnings use deadlines and reported delays rather than predicted travel times. |
| Report incidents or cargo damage | Open the trip conversation and choose **Report incident or damage**. Enter the type, severity, location, and description. Cargo damage also needs affected cargo details. Attach up to two JPEG, PNG, or WebP images, each up to **250 KB**. Dispatch or admin can resolve reports with a note. |
| Review trip activity | As office staff, open **Trip history**, find a trip, and choose **View history** to see its details and activity. Admins and dispatchers can open a trip in **My trips**. |
| Review delivery performance | As admin, dispatcher, or office staff, open **Reports**, choose dates, and export CSV if needed. |
| Review fleet activity | As admin, open **Admin dashboard** for trip volume, driver readiness, and fleet utilization. Select a month on the volume chart to read its counts. |
| Review billing and payments | As office staff or admin, open **Billing** for invoice counts, billed totals, outstanding balances, and recorded payments grouped by invoice date. |
| Try a sample invoice | As admin, open **Billing** and choose **Generate sample transaction**. The completed sample opens with an invoice ready to print. Office staff can find it under **Billing → Show → Sample transactions**. **Reset samples** removes generated sample trips and their invoices. Billing totals and delivery reports use regular trips only. |
| Review messages | As admin, dispatcher, or office staff, open **SMS history** for incoming and outgoing messages, including failures and unmatched phone numbers. |
| Chat with dispatch or update a trip online | As a driver, open **My trips**, choose a trip, and use **Online chat** over Wi-Fi or mobile data. Use the status buttons in chat to report progress. Choose **SMS** to see the phone texting instructions. |

Drivers see their own trips and messages. Office staff have read-only access to trip history, SMS history, and delivery reports. Trips awaiting delivery verification or with billing records cannot be edited or deleted. Trips with incident reports must also be retained.

Maps need an internet connection. Dispatch can suggest the nearest available driver when a pickup pin exists and the driver shared a location within the last 30 minutes. This uses straight-line distance. Drivers without recent locations can still be selected manually.

## Start and stop the app

**To use it again:** start MySQL in XAMPP, open a terminal in the project folder, and run:

```powershell
npm run dev
```

Open the address shown in the terminal. You do not need to import the database or install packages every time.

**To stop it:** press **Ctrl+C** in the terminal. You can then stop MySQL in XAMPP. Closing the browser alone does not stop the app. Saved work stays in the database.

**localhost** means the computer you are currently using. Opening the same address on a phone will not connect to this computer.

## Common problems

| Problem | What to check |
| --- | --- |
| npm is not recognized | Make sure Node.js is installed, close the terminal, and open a new one. |
| PowerShell says npm.ps1 cannot run | Use `npm.cmd install` and `npm.cmd run dev`, or run the commands in Command Prompt. |
| The browser cannot open the app | Keep `npm run dev` running and use the exact Local address printed in the terminal. |
| The app cannot connect to the database | Start MySQL. Check the username, password, port, and database name in `.env`, then restart the app. |
| A table or column is missing | For a new installation, check that the `server/schema.sql` import finished successfully. For an existing installation, see the upgrade notes below. |
| A port is already in use | Stop any other copy of the app. The browser usually uses port 5173 and the app server uses 3001. |
| Sign-in details do not work | Check whether the account settings were customized. Existing passwords stay the same when `.env` changes. Ask an admin to reset a team account if needed. |
| No driver is available | Complete the driver's profile and check availability and active trips. |
| A map or location does not appear | Check the internet connection and browser location permission. Phone location sharing usually will not work over a plain HTTP network address. |
| No text message reaches a phone | In-app chat and the simulator do not send real SMS. For real messages, check the [SMS setup guide](SMS_SETUP.md). |

## Set up real SMS (optional)

For messages sent to real phone numbers, follow the [step-by-step SMS setup guide](SMS_SETUP.md). It includes official downloads, Android app installation, a Windows USB connection, `.env` settings, incoming-reply registration, and a send-and-reply test.

You need an Android gateway phone with a working SIM and SMS credit or a text plan, plus a separate driver phone for testing. For the USB setup, also download [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools). Get the gateway app through its [official installation and download page](https://docs.sms-gate.app/installation/).

The **SMS simulator** and **Online chat** options work without this setup and do not send carrier SMS. Check the guide's gateway compatibility note if real sending returns a 404 or message-format error.

## Technical setup and upgrades

These options are for whoever maintains the installation. Everyday users can follow the steps above.

### Run without the development server

With Node.js installed, the database ready, `.env` configured, and `npm install` completed, run:

```powershell
npm run build
npm start
```

Open <http://localhost:3001>. Repeat the build after changing the frontend. Keep MySQL running.

### Use Docker instead of XAMPP

Docker is an alternative setup. Choose either the Node.js/XAMPP steps above or this option.

1. Open the [official Docker Desktop for Windows download and installation page](https://docs.docker.com/desktop/setup/install/windows-install/). Check its system requirements and choose the installer for your computer.
2. Run the downloaded installer. Choose **Use WSL 2 instead of Hyper-V** if offered. WSL 2 is the Windows feature Docker uses to run Linux containers.
3. Finish installation and restart Windows if asked. If Docker reports that WSL needs installation or an update, follow the instructions on that official page, then reopen Docker Desktop.
4. Open **Docker Desktop** from the Start menu, complete its setup prompts, and wait until the engine is running. Keep Docker Desktop running while using the app.
5. Open a new PowerShell window and check:

```powershell
docker --version
docker compose version
```

Both should print version information. Docker Desktop includes Docker Compose. In PowerShell, switch to the project folder and start the app:

```powershell
cd C:\xampp\htdocs\kargalink
docker compose up --build -d
```

Wait for startup to finish, then open <http://localhost:3001>. Docker runs the app and its own MySQL database, separate from XAMPP. You do not need to import SQL or install Node.js separately for this option.

- Stop: `docker compose down`. Saved data remains in the `mysql_data` volume. Deleting this volume deletes the saved database.
- Start again: `docker compose up -d`.
- View startup errors: `docker compose logs -f app`. Press Ctrl+C to leave the log view.

Before the first start, you can set account details in the root `.env` using the same account variables as `.env.example`. Docker also accepts `MYSQL_ROOT_PASSWORD`, `MYSQL_APP_PASSWORD`, and `APP_PORT` (default `3001`). Compose supplies its own `DB_*` settings; changing those in `.env` does not configure the Docker database. Changing database passwords after initialization does not update MySQL's stored credentials.

Docker imports `server/schema.sql` only when its database volume is first created. Existing accounts are preserved. SMS and cookie settings can also be supplied through `.env`. A gateway URL must be reachable from inside the container, where `localhost` refers to the container itself.

### Upgrading an existing installation

**Back up the database first. Do not use a fresh setup import as an upgrade procedure.** In phpMyAdmin, select the existing database and use **Export > Quick > SQL > Export/Go** to save a copy.

Apply only the changes your installation is missing, in the order listed. Some SQL files are intended to run once and can fail if imported again. If you are unsure what is installed, have the person maintaining the database check before importing them.

To import a listed SQL file, select the existing database in phpMyAdmin, open **Import**, choose the file, and click **Import/Go**.

| Missing feature | Upgrade file or command |
| --- | --- |
| Accounts and sessions | Import `server/auth-migration.sql`. |
| Roles on an older users table | Import `server/roles-migration.sql` only if the `role` column is missing. Existing accounts become drivers. |
| Driver records linked to accounts | Import `server/driver-accounts-migration.sql` after roles. |
| Driver vehicle details | Import `server/driver-vehicle-migration.sql`. |
| Driver selfies | Import `server/driver-selfie-migration.sql`. |
| Real SMS and second contact numbers | Import `server/sms-migration.sql`, then `server/secondary-phone-migration.sql`. |
| Trip map pins | Import `server/trip-map-migration.sql`. |
| Driver locations and longer cargo descriptions | Import `server/driver-location-cargo-migration.sql`. |
| Office staff and invoices | Import `server/billing-migration.sql`. |
| Delivery verification and billing handoff | Run `npm run migrate:workflow` after the billing migration. |
| Availability, monitoring, and incidents | Run `npm run migrate:safety` after the workflow migration. |
| Saved truck assignments | Run `npm run migrate:fleet`. |
| Trip log fields, vehicle specifications, and sample transactions | Run `npm run migrate:trip-log`. Existing records keep their data. Enter missing vehicle specifications in **Manage trucks**. |
| Optional cleanup of retired sample drivers | Run `npm run migrate:accounts` after the fleet migration. Only matching unused samples are removed; linked accounts and history are preserved. |

Run commands from the project folder with MySQL running and `.env` pointing to the intended database. Restart the app afterward. Fresh installations already include these features.

The npm migration commands back up the database to your home folder's `.kargalink-backups` directory before applying repeatable changes. They use `C:/xampp/mysql/bin/mysqldump.exe` on Windows or `mysqldump` on PATH elsewhere. Set `MYSQLDUMP_PATH` in `.env` if needed. The workflow migration preserves existing Delivered trips and invoices and creates missing billing records.

### Network settings and checks

- The browser normally uses port `5173`; the API uses `3001`. Vite forwards development requests to the API. The built app serves both from port `3001`.
- For a separate frontend origin, set `CORS_ORIGINS` to exact allowed origins, separated by commas, including scheme and port. Set `VITE_API_URL` to the API origin before starting Vite or building.
- For cross-site sessions, use HTTPS, `COOKIE_SAME_SITE=none`, and `COOKIE_SECURE=true`. Browser third-party cookie policies may still block sessions. For public deployment, use HTTPS, secure cookies, and login rate limiting.
- Keep the database and trip-entry devices in the same local timezone because deadlines use local database date/time values.
- Sessions last seven days; signing out revokes the current session. Passwords use salted scrypt hashes.
- See [SMS_SETUP.md](SMS_SETUP.md) for gateway configuration, driver SMS commands, automatic replies, and reporting definitions.
- Run `npm test` for the automated checks, or `node --test server/billing.test.js` for billing alone. Database integration checks require MySQL access and permission to create and remove separate test databases. The billing integration check uses port `3098`.
