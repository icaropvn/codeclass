# Third-party notices

The `code-xml` and `list-checks` icons in `apps/web/src/shared/ui/Icon.tsx` are
from [Lucide](https://github.com/lucide-icons/lucide), under the ISC License:

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

## Browser C compiler

The optional in-browser C validator includes the [Runno WASI runtime](https://github.com/taybenlor/runno/tree/af05728f02d907210d28587b4c32a306e79e312e/packages/wasi) (MIT)
and [tar-browserify](https://github.com/jospete/obsidize-tar-browserify/tree/cad764aebf6ec486d9f1e4ffaba7caf7ec6f4aec) (MIT).
It serves SHA-256-verified Clang, LLD, and a WASI sysroot from the
[Runno toolchain distribution](https://github.com/taybenlor/runno/tree/af05728f02d907210d28587b4c32a306e79e312e/langs).
Clang and LLD are distributed with the [wasm-clang licenses](https://github.com/binji/wasm-clang/tree/648c4a89997a351eef75cdaec3ef5b89d4937dec).
The runtime also includes the [wasi-libc license notices](https://github.com/WebAssembly/wasi-libc/blob/9d4d35ac79713a77eef55ad1916a7f59e76d15b5/LICENSE).
