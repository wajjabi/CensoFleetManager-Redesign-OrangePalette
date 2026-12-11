# Fleet — Redesign (orange palette, 2026)

> **This is the REDESIGN, not the original app.**
> It is a separate copy of [prosperity8874/CensoFleetManager](https://github.com/prosperity8874/CensoFleetManager) with the new design from the Fleet website: light mode only, the orange / yellow / blue / green / purple palette, thick ink outlines, hard shadows, Clash Display and Archivo fonts, a launch splash, and the new home layout (setup carousel, quick actions, dropdown sections).
> The original repo is unchanged. Nothing here has been merged into it.
> The full design system is in [DESIGN.md](DESIGN.md).

Mobile-first React and Vite prototype, styled with Tailwind CSS v4. Run `npm ci` and `npm run dev` with Node 22. Run `npm run build` to build the static production bundle.

Create an account in three steps: name, UK mobile number and vehicle registration. Fleet adds a sample MOT reminder. Log out and log back in with the same mobile number. The dashboard puts tickets first. Use **Scan a notice** to add a sample ticket or review a photo and confirm the deadline. Use **Mark handled** to close a notice.

Tap a vehicle to open its dashboard: everything for that car in one place. **Tickets & charges** (parking, speeding, bus lane PCNs, congestion charge, ULEZ/Clean Air Zone, tolls), **Legal & renewals** (MOT, road tax, insurance renewal, parking permit, breakdown cover, warranty), **Payments** (finance, insurance and lease instalments, with a monthly total), **Servicing & upkeep** (service, oil change, tyre change, brakes, car wash, recalls), your own custom reminders, and **Documents** (V5C, insurance certificate, MOT certificate, permits, receipts and more, stored as photos or PDFs). Repeating items roll forward to the next date when you mark them done. To track a new kind of item, add one entry to `src/lib/categories.js`.

Accounts, vehicles, reminders and document details persist in the current browser only. Login checks the mobile number against accounts on this device and sends no code. Notice photos stay in memory for review. Document files are stored in this browser's IndexedDB. Secure accounts, live vehicle lookup, photo recognition and notification delivery are pending.
