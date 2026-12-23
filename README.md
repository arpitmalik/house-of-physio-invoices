# House of Physio · Invoices

A free invoice maker for House of Physio. Edit on the left, live PDF on the right.
Runs entirely in the browser: no server, no login, no database, nothing sent anywhere.

## What it does
- Patient, sessions (one-tap price list), payment (full, part, split), invoice number.
- "Bill of Supply" by default (GST-exempt services); switch on GST mode for a "Tax Invoice"
  with CGST + SGST (same state) or IGST (other state). Check GST wording with your CA.
- 5 templates (Modern, Classic, Minimal, Receipt A5, Compact) and full design control:
  colours, font, labels, page size, margins, logo size, columns, section order.
- Logo, signature, UPI QR code (with the amount due), bank details, terms, package validity.
- Download, Share (WhatsApp on phones), Print. Works on phones.

## What is saved, and where
Only in this browser's storage: clinic details, bank/UPI, design, price list, next invoice number.
Patient details and sessions are not saved unless you switch on **History → Keep a copy of each invoice in this browser**.
Then each invoice you download, share or print is kept here (with the patient's name and phone), so it can be found, opened
again or repeated. Copies stay in this browser: they're in the backup file, never in the setup link.
To use it on another device: **Other devices & backup → Copy setup link**, open it there.
The link contains bank and UPI details, so keep it private. Logo and signature aren't in the link
(add them on each device, or use the backup file).

## Develop
```bash
npm install
npm run dev      # http://localhost:5173
npm test         # money maths, saving, setup link
npm run build
```

## Publish on GitHub Pages
1. Create a GitHub repository and push this folder to its `main` branch.
2. In the repository: Settings → Pages → Source: **GitHub Actions**.
3. Every push to `main` runs the tests, builds, and publishes
   (`.github/workflows/pages.yml`). The site is at `https://<user>.github.io/<repo>/`.

The code is public on a free GitHub account, so never put bank details, phone numbers or
patient data in the code. Type them into the app instead.

Fonts (Inter, Noto Sans, Noto Serif, Poppins) are under the SIL Open Font License.
