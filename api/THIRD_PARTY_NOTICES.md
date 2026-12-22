# Third-party notices

Data that the server embeds or downloads, with its source and license. Go modules the server
depends on keep their own licenses in their own repositories.

## Model provider SDKs

`internal/ai` calls Claude and OpenAI through their official Go modules, compiled into the binary unchanged.
Both are licensed under the Apache License 2.0 (http://www.apache.org/licenses/LICENSE-2.0) and ship no
NOTICE file:

- `github.com/anthropics/anthropic-sdk-go/v2` (https://github.com/anthropics/anthropic-sdk-go). Its
  `LICENSE-MIT` also covers earlier contributions, Copyright 2023 Anthropic, PBC.
- `github.com/openai/openai-go/v4` (https://github.com/openai/openai-go).

## PDF files

`internal/api` cuts the PDFs added for the AI agent into parts of a few pages with
`github.com/pdfcpu/pdfcpu` (https://github.com/pdfcpu/pdfcpu), Copyright The pdfcpu Authors, licensed under
the Apache License 2.0 (http://www.apache.org/licenses/LICENSE-2.0), compiled into the binary unchanged. It
ships no NOTICE file. The Roboto font embedded in it is under the same license, as is the module
`github.com/xdg-go/stringprep` (https://github.com/xdg-go/stringprep) it brings with it. The other one,
`github.com/hhrutter/tiff` (https://github.com/hhrutter/tiff):

```
Copyright (c) 2009 The Go Authors. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

   * Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.
   * Redistributions in binary form must reproduce the above
copyright notice, this list of conditions and the following disclaimer
in the documentation and/or other materials provided with the
distribution.
   * Neither the name of Google Inc. nor the names of its
contributors may be used to endorse or promote products derived from
this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Embedded in the binary

`internal/analytics/lists/` holds lists that analytics matches requests against; `update.go` in that
directory fetches them again, and each file's first line names the commit it came from.

### Crawler user agents (`crawlers.txt`)

The `pattern` field of every entry of `crawler-user-agents.json` from
https://github.com/monperrus/crawler-user-agents, used to drop events from crawlers.

```
The MIT License (MIT)

Copyright (c) 2017 Martin Monperrus

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

### Search engines, social networks and AI assistants (`sources.tsv`)

The names and hosts of `SearchEngines.yml`, `Socials.yml` and `AIAssistants.yml` from
https://github.com/matomo-org/searchengine-and-social-list, released under CC0 1.0 Universal
(https://creativecommons.org/publicdomain/zero/1.0/). Used to name a visit's source and pick its
channel. Yuva adds its own assistants and webmail hosts in `internal/analytics/sources.go`.

### Referrer spam (`spammers.txt`)

`spammers.txt` from https://github.com/matomo-org/referrer-spam-list, in the public domain (its
package declares CC0-1.0). Events whose referrer is on the list are dropped.

### Geist and Geist Mono (`internal/api/fonts/`)

`Geist-Variable.woff2` and `GeistMono-Variable.woff2` from the `geist` package 1.7.2
(https://github.com/vercel/geist-font), served by the public status pages so they need no outside
host. Licensed under the SIL Open Font License 1.1, copied in `internal/api/fonts/OFL.txt`:

```
Copyright (c) 2023 Vercel, in collaboration with basement.studio

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL

-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION AND CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

### Disposable e-mail domains (`internal/signupguard/disposable_email_blocklist.conf`)

`disposable_email_blocklist.conf` from https://github.com/disposable-email-domains/disposable-email-domains
(commit fe48a3092fd7749893732f1c089730acccd78817), used under `YUVA_SIGNUP=open` to refuse sign-up from
throwaway domains. The list is released into the public domain under CC0 1.0 Universal
(https://creativecommons.org/publicdomain/zero/1.0/); no attribution is required.

### SAML service provider (`third_party/saml/`)

The `saml`, `logger` and `xmlenc` packages of https://github.com/crewjam/saml v0.5.1, without its
tests, examples and the `samlsp`, `samlidp` and `testsaml` packages. `go.mod` replaces
`github.com/crewjam/saml` with this directory. It is patched for GO-2026-6909, as upstream did in
https://github.com/crewjam/saml/pull/679: `schema.go` is the one from v0.5.2, which binds assertion
elements to the SAML assertion namespace, and `validateAssertion` and `validateLogoutResponse` in
`service_provider.go` return an error for a missing `Subject`, `Conditions`,
`SubjectConfirmationData` or LogoutResponse `Issuer` instead of panicking.

```
Copyright (c) 2015, Ross Kinder
All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
this list of conditions and the following disclaimer in the documentation
and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Downloaded at run time

### DB-IP IP to City Lite

With `YUVA_GEOIP=dbip` (the default) each server downloads the month's IP to City Lite database from
https://db-ip.com/db/download/ip-to-city-lite into `YUVA_GEOIP_DIR`. It is not part of the source
or the image. The database is licensed under the Creative Commons Attribution 4.0 International
License (https://creativecommons.org/licenses/by/4.0/): pages that show locations from it must credit
"IP Geolocation by DB-IP" with a link to https://db-ip.com, which `GET
/v1/analytics/properties/{id}/health` returns as `geoip.attribution` and `geoip.attribution_url`.
