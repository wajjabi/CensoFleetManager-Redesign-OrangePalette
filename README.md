# Fleet

Mobile-first React and Vite prototype, styled with Tailwind CSS v4 and shadcn/ui, plus components from Aceternity UI (Text Generate Effect) and Cult UI (Texture Button). Run `npm ci` and `npm run dev` with Node 22. Run `npm run build` to build the static production bundle.

Create an account in three steps: name, UK mobile number and vehicle registration. Fleet adds a sample MOT reminder. Log out and log back in with the same mobile number. The dashboard puts tickets first. Use **Scan a notice** to add a sample ticket or review a photo and confirm the deadline. Use **Mark handled** to close a notice.

Accounts, vehicles and confirmed notices persist in the current browser only. Login checks the mobile number against accounts on this device and sends no code. Photos stay in memory for review. Secure accounts, live vehicle lookup, photo recognition and notification delivery are pending.
