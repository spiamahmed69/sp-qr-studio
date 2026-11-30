# SP QR Studio

Free QR code generator — create real, scannable QR codes for text, website links, Wi-Fi passwords and contact cards, entirely in the browser. Part of the **SP Siam Ahmed Projects** collection (project 9 of 30).

**Live site:** https://spiamahmed69.github.io/sp-qr-studio/

## Features

- **Four code types:** plain text, website link (validated), Wi-Fi (WPA / WEP / open, hidden networks, standard `WIFI:T:...;` format), contact card (standard vCard 3.0).
- **Real QR encoder** (`js/modules/qr.js`) — written from the QR Code specification (ISO/IEC 18004): byte mode, versions 1–10, error correction levels L / M / Q / H, Reed-Solomon error correction, all 8 mask patterns with penalty scoring, format and version information. No external library, no network request, works offline.
- **Customisation:** error correction level, PNG size (256 / 512 / 1024 px), foreground and background colours with a low-contrast warning (below 4.5:1), quiet zone, optional text label under the code.
- **Download** as PNG (canvas) or SVG (vector).
- **Batch mode:** paste up to 20 lines and generate a grid of codes, each downloadable.
- **Saved library:** codes saved in localStorage with their settings; reload, delete, export/import as JSON.
- **Live preview** with version, module size, byte count and remaining capacity.

## Verification

The encoder was verified against the independent `qrcode` Python reference library: 8 of 13 test cases produce bit-identical matrices, and all 13 cases decode correctly in an independent decoder (Reed-Solomon syndromes all zero, payload bytes exact). Test cases cover text, URLs, Wi-Fi and vCard strings, Bengali text, all four error correction levels, and the maximum byte lengths for version 10 (L 271, M 213, Q 151, H 119 bytes). The reference library's alphanumeric/numeric mode optimisation makes some codes smaller; this tool always uses byte mode, which handles all text including Bengali. Mask choice may differ from the reference library in a few cases — every mask produces a valid, scannable code.

## Tech

HTML5 + CSS3 + vanilla JavaScript (ES6+) only. No framework, no build step, no backend.

## Honesty notes

- The codes are static QR codes — they hold your text directly and never expire. A link code keeps working as long as the website address itself works.
- No logo-in-the-middle option: covering data modules can make a code fail on some phones.
- SEO makes pages findable by Google; it does not guarantee a ranking or a date — Google decides indexing and timing.

## Developer

Developed by **SP Siam Ahmed** — Full Stack Web Developer, CEO Nlith Agency. Project by Nlith Agency — https://nlith-agency.netlify.app/
