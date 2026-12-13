KargaLink wireframe update

This package contains 25 editable desktop and mobile wireframes based on the app at commit 708ac1b. The frames use demonstration records and cover sign-in and registration, driver onboarding, billing and invoices, SMS conversations, and driver location in dispatch.

Import into the existing KargaLink file

1. Open the existing design in the Figma desktop app and select the wireframe page.
2. Use Plugins > Development > Import plugin from manifest and select manifest.json in this folder.
3. Run KargaLink Wireframe Update from Plugins > Development. It adds a section to the right of the existing canvas, with editable text, controls and prototype links. Select a frame and use Present to try the connected views.

If Figma asks for a development plugin ID, create a Run once plugin in Figma Desktop and copy the ID from its generated manifest into this package’s manifest.json, then import again.

The cover and logo are included as image assets. The wireframe content was checked against the local app at 1440 px and 390 px. The importer was checked locally against the Plugin API shape. Installation and rendering in Figma Desktop still require verification.

Original design
https://www.figma.com/design/Gg5RRAplsMfNwsJGqIx7m8?node-id=4-2

Figma plugin import guide
https://help.figma.com/hc/en-us/articles/38457121114263-Create-a-Figma-Design-plugin-with-the-Figma-MCP-server-and-agentic-tools
