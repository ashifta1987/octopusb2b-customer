# Commerce and customer sales channels

For every Octopus Commerce change in ashifta1987/octopusb2b-connect, review and update My Sales Channels (/integrations) in ashifta1987/octopusb2b-customer in parallel. Link both pull requests and verify customer-visible behavior before release. For internal changes with no customer impact, document why in the PR.

Keep channel names, availability, setup permissions, listings, inventory, order handling, tracking and errors consistent. Read organisation data through authenticated Mother APIs. Never expose demo fixtures or represent a waitlist, saved preference or diagnostic as live sync. Test permissions, empty states, failure, and connected stores. Release compatible backend changes first.
