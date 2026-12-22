# Third-party notices

## Reicon Icons — `reicon-react` 1.2.7

Lantern V2 uses `reicon-react` (pinned exact at `1.2.7`) for the semantic icons in
`app/src/components/Icon.tsx`: only the 26 Outline icons that the workbench uses are imported
(tree-shaken, bundled locally, no CDN). `BrandMark` remains Lantern's own SVG.

Upstream: https://reicon.dev · https://github.com/dqev/reicon · npm package `reicon-react`

License (MIT). The installed npm package declares `"license": "MIT"` and links to the repository
LICENSE, but does not ship the LICENSE file itself; the text below is from
https://github.com/dqev/reicon/blob/main/LICENSE (retrieved 2026-12-22), which carries
"Copyright (c) 2025 REICON". The license page at https://reicon.dev/license (retrieved 2026-12-22)
renders the same MIT text with "Copyright (c) 2025 Dev Chauhan"; both copyright lines are listed
here to cover either wording.

```text
MIT License

Copyright (c) 2025 REICON
Copyright (c) 2025 Dev Chauhan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Base icon sets (attribution note)

Reicon's base icons are built from elements of the following icon sets
(https://reicon.dev/license and the Reicon README, retrieved 2026-12-22):

- **Solar Icons** — designed by 480 Design and package maintained by Saoudi H.; released under
  CC BY 4.0 and MIT Licenses. https://solar-icons.vercel.app/
- **Zappicon** — subject to the Zappicon License. https://zappicon.com/

Upstream credit questions: hello@reicon.dev
