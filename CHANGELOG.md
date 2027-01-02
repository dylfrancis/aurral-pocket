# Changelog

## [0.21.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.20.1...v0.21.0) (2027-01-02)


### Features

* **artist:** fill the artist page header with the photo ([#789](https://github.com/dylfrancis/aurral-pocket/issues/789)) ([@dylfrancis](https://github.com/dylfrancis)) ([97e2948](https://github.com/dylfrancis/aurral-pocket/commit/97e2948e48d6574838838eb695ff433edcfb7fd5))
* **artist:** remove the numbers from the artist's song rows ([#791](https://github.com/dylfrancis/aurral-pocket/issues/791)) ([@dylfrancis](https://github.com/dylfrancis)) ([639e5b5](https://github.com/dylfrancis/aurral-pocket/commit/639e5b5e70e41d4d2b0222ed23dd51be1a396511))
* **flows:** add Favorites as a flow source ([#820](https://github.com/dylfrancis/aurral-pocket/issues/820)) ([#821](https://github.com/dylfrancis/aurral-pocket/issues/821)) ([@dylfrancis](https://github.com/dylfrancis)) ([8d2e424](https://github.com/dylfrancis/aurral-pocket/commit/8d2e424ef2731752caf17e0aa0bcbdb31b079811))


### Bug Fixes

* **player:** cap the retries of a queue's last song on iPhone ([#804](https://github.com/dylfrancis/aurral-pocket/issues/804)) ([@dylfrancis](https://github.com/dylfrancis)) ([05582c6](https://github.com/dylfrancis/aurral-pocket/commit/05582c66d6c9b25f03705574aaf3a9dbce6ad21d))
* **player:** move on from a cached song when the next one fails ([#806](https://github.com/dylfrancis/aurral-pocket/issues/806)) ([@dylfrancis](https://github.com/dylfrancis)) ([a4de4e3](https://github.com/dylfrancis/aurral-pocket/commit/a4de4e34c62e48010fb27aaeceb47e756d6d2afe))
* **player:** play a song on iPhone once its stream comes back ([#807](https://github.com/dylfrancis/aurral-pocket/issues/807)) ([@dylfrancis](https://github.com/dylfrancis)) ([659bc84](https://github.com/dylfrancis/aurral-pocket/commit/659bc84629e23ecf5378dda433427ad02b0ff041))
* **player:** stream a song whose cached file won't play ([#794](https://github.com/dylfrancis/aurral-pocket/issues/794)) ([#803](https://github.com/dylfrancis/aurral-pocket/issues/803)) ([@dylfrancis](https://github.com/dylfrancis)) ([00122be](https://github.com/dylfrancis/aurral-pocket/commit/00122be77ffdc186e39cda10224af4be734b0d61))
* **previews:** wait for Aurral whole-song preparation ([#818](https://github.com/dylfrancis/aurral-pocket/issues/818)) ([@ftpotential](https://github.com/ftpotential)) ([467c369](https://github.com/dylfrancis/aurral-pocket/commit/467c369315066e0c98765a0ce0016512b9ead1a4)), refs [#817](https://github.com/dylfrancis/aurral-pocket/issues/817)
* **ui:** align button styling across the app ([#795](https://github.com/dylfrancis/aurral-pocket/issues/795)) ([@dylfrancis](https://github.com/dylfrancis)) ([e8f06db](https://github.com/dylfrancis/aurral-pocket/commit/e8f06dbb6aa7592b6091ffb9f0aa7f6d846fcf12))


### Performance Improvements

* **ios:** stop bundling the Android icon font ([#802](https://github.com/dylfrancis/aurral-pocket/issues/802)) ([@lklynet](https://github.com/lklynet)) ([8f491f4](https://github.com/dylfrancis/aurral-pocket/commit/8f491f40af7c58e7f8585992b5ccf79d6d91dcfe))
* **network:** load covers at the size they're shown ([#799](https://github.com/dylfrancis/aurral-pocket/issues/799)) ([@lklynet](https://github.com/lklynet)) ([b6259f9](https://github.com/dylfrancis/aurral-pocket/commit/b6259f925a94927f7631484d455028450c748456))
* **player:** re-render only the song rows a skip or a pause changes ([#800](https://github.com/dylfrancis/aurral-pocket/issues/800)) ([@lklynet](https://github.com/lklynet)) ([e4ff52d](https://github.com/dylfrancis/aurral-pocket/commit/e4ff52d0a30625e7c09d1d07fa129478710e28d7))
* **player:** save the position without rewriting the whole queue ([#801](https://github.com/dylfrancis/aurral-pocket/issues/801)) ([@lklynet](https://github.com/lklynet)) ([338a9cd](https://github.com/dylfrancis/aurral-pocket/commit/338a9cde462946d0e4e1f5b54593766d3bc03d6f))

## [0.20.1](https://github.com/dylfrancis/aurral-pocket/compare/v0.20.0...v0.20.1) (2026-12-28)


### Bug Fixes

* **carplay:** keep the app running when CarPlay refuses a call ([#781](https://github.com/dylfrancis/aurral-pocket/issues/781)) ([#787](https://github.com/dylfrancis/aurral-pocket/issues/787)) ([@dylfrancis](https://github.com/dylfrancis)) ([5f86de2](https://github.com/dylfrancis/aurral-pocket/commit/5f86de249ceceb4727eccedaa38f64d3713258d2))
* **offline:** save from servers Android's downloader can't reach ([#771](https://github.com/dylfrancis/aurral-pocket/issues/771)) ([#785](https://github.com/dylfrancis/aurral-pocket/issues/785)) ([@dylfrancis](https://github.com/dylfrancis)) ([4c2b111](https://github.com/dylfrancis/aurral-pocket/commit/4c2b111edb9375655b2b1a91eb9eed7570cb6764))
* **player:** redraw Android artwork in sRGB before sharing it ([#768](https://github.com/dylfrancis/aurral-pocket/issues/768)) ([#777](https://github.com/dylfrancis/aurral-pocket/issues/777)) ([@dylfrancis](https://github.com/dylfrancis)) ([e8eee79](https://github.com/dylfrancis/aurral-pocket/commit/e8eee79a0a125b28fa5ccf112ff780eca4b6678a))
* **player:** resume a stream after a long pause ([#769](https://github.com/dylfrancis/aurral-pocket/issues/769)) ([@alexalex89](https://github.com/alexalex89)) ([2dc3166](https://github.com/dylfrancis/aurral-pocket/commit/2dc316699a95809c89396e51f94db76c1ebfc53a))
* **player:** shuffle the whole Songs list, not only the loaded songs ([#770](https://github.com/dylfrancis/aurral-pocket/issues/770)) ([#780](https://github.com/dylfrancis/aurral-pocket/issues/780)) ([@dylfrancis](https://github.com/dylfrancis)) ([de7c13b](https://github.com/dylfrancis/aurral-pocket/commit/de7c13bdb2899e43a1f4831a52983c772874e826))
* **playlists:** open saved playlists while the server can't be reached ([#764](https://github.com/dylfrancis/aurral-pocket/issues/764)) ([#782](https://github.com/dylfrancis/aurral-pocket/issues/782)) ([@dylfrancis](https://github.com/dylfrancis)) ([a5f8c4b](https://github.com/dylfrancis/aurral-pocket/commit/a5f8c4b613465daad96b3673a384a5f5c7d1b7e1))

## [0.20.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.19.3...v0.20.0) (2026-12-25)


### Features

* **album:** show a plugin's album groups ([#676](https://github.com/dylfrancis/aurral-pocket/issues/676)) (@Collin12-bit) ([dba0e76](https://github.com/dylfrancis/aurral-pocket/commit/dba0e76bfed8d6a165fb256278639b0c586d4100))
* **album:** show server downloads and phone saves as separate chips ([#639](https://github.com/dylfrancis/aurral-pocket/issues/639)) ([#734](https://github.com/dylfrancis/aurral-pocket/issues/734)) ([@dylfrancis](https://github.com/dylfrancis)) ([a232a5d](https://github.com/dylfrancis/aurral-pocket/commit/a232a5de21cf4f81748826706e990c683d864b85))
* **artist:** show an artist's saved music on the artist page offline ([#754](https://github.com/dylfrancis/aurral-pocket/issues/754)) ([#756](https://github.com/dylfrancis/aurral-pocket/issues/756)) ([@dylfrancis](https://github.com/dylfrancis)) ([badab36](https://github.com/dylfrancis/aurral-pocket/commit/badab36a27d11af1339e0ac52f979ead97499f66))
* **discover:** choose how many songs Bridge Two Songs uses ([#757](https://github.com/dylfrancis/aurral-pocket/issues/757)) ([@dylfrancis](https://github.com/dylfrancis)) ([9c18ab4](https://github.com/dylfrancis/aurral-pocket/commit/9c18ab4eeded69f9f3f593ed52cf106682409ae3))
* **discover:** match For You and Explore to Aurral's new Discover ([#706](https://github.com/dylfrancis/aurral-pocket/issues/706)) ([#714](https://github.com/dylfrancis/aurral-pocket/issues/714)) ([@dylfrancis](https://github.com/dylfrancis)) ([b57e8ff](https://github.com/dylfrancis/aurral-pocket/commit/b57e8ffc58750d5d3427cc5cb7b52986f92dbbac))
* **favorites:** show favorite artists and albums as rows with View All pages ([#686](https://github.com/dylfrancis/aurral-pocket/issues/686)) ([@dylfrancis](https://github.com/dylfrancis)) ([7474f4f](https://github.com/dylfrancis/aurral-pocket/commit/7474f4f4c7772efca3fe52e865e6cd66b8d8bcb1))
* **player:** add a sleep timer to Now Playing ([#709](https://github.com/dylfrancis/aurral-pocket/issues/709)) ([#761](https://github.com/dylfrancis/aurral-pocket/issues/761)) ([@dylfrancis](https://github.com/dylfrancis)) ([2778d28](https://github.com/dylfrancis/aurral-pocket/commit/2778d2818e329dcfb08b9b26a93bada7e73245b7))
* **player:** add Go to Album to Now Playing for flow and playlist songs ([#681](https://github.com/dylfrancis/aurral-pocket/issues/681)) ([#755](https://github.com/dylfrancis/aurral-pocket/issues/755)) ([@dylfrancis](https://github.com/dylfrancis)) ([c81f561](https://github.com/dylfrancis/aurral-pocket/commit/c81f5616c8dba50e0f178231c47206bc8b48cf33))
* **player:** play whole-song previews of songs the Library doesn't have ([#765](https://github.com/dylfrancis/aurral-pocket/issues/765)) ([@dylfrancis](https://github.com/dylfrancis)) ([984feb6](https://github.com/dylfrancis/aurral-pocket/commit/984feb65edb96a81eabeada403cc85b0a5ad28c3))
* **player:** scroll long song names in the mini player ([#689](https://github.com/dylfrancis/aurral-pocket/issues/689)) ([@dylfrancis](https://github.com/dylfrancis)) ([f2939b7](https://github.com/dylfrancis/aurral-pocket/commit/f2939b73624463609a3cbed8c4eddd5d855df693))
* **playlists:** delete a playlist's downloaded songs with it ([#729](https://github.com/dylfrancis/aurral-pocket/issues/729)) ([#762](https://github.com/dylfrancis/aurral-pocket/issues/762)) ([@dylfrancis](https://github.com/dylfrancis)) ([13e7584](https://github.com/dylfrancis/aurral-pocket/commit/13e7584c78be17f7533dc840e7075b2abdcea7f8))
* **playlists:** show playlists as a grid or a list ([#720](https://github.com/dylfrancis/aurral-pocket/issues/720)) ([#760](https://github.com/dylfrancis/aurral-pocket/issues/760)) ([@dylfrancis](https://github.com/dylfrancis)) ([32ae554](https://github.com/dylfrancis/aurral-pocket/commit/32ae554c35b4fe9db6555127fa983c609f508ede))
* **settings:** add themes, accent colors and Immersive mode ([#670](https://github.com/dylfrancis/aurral-pocket/issues/670)) ([#708](https://github.com/dylfrancis/aurral-pocket/issues/708)) ([@dylfrancis](https://github.com/dylfrancis)) ([b2d96d4](https://github.com/dylfrancis/aurral-pocket/commit/b2d96d4d37c71ec34041d2b0a155b10169ff8822))
* **settings:** split Storage into Cache and Saved Offline sections ([#664](https://github.com/dylfrancis/aurral-pocket/issues/664)) ([#748](https://github.com/dylfrancis/aurral-pocket/issues/748)) ([@dylfrancis](https://github.com/dylfrancis)) ([9c76340](https://github.com/dylfrancis/aurral-pocket/commit/9c76340b18c2a8c6c9890c89e3d4568b5fe7cb9a))
* **shazam:** add a matched song to the Library from its sheet ([#683](https://github.com/dylfrancis/aurral-pocket/issues/683)) ([#758](https://github.com/dylfrancis/aurral-pocket/issues/758)) ([@dylfrancis](https://github.com/dylfrancis)) ([acb9a3b](https://github.com/dylfrancis/aurral-pocket/commit/acb9a3b9974774e80bf18e78cd71ecc1e0f21bc4))
* **ui:** show Play and Shuffle as pills where a page has no action beside them ([#687](https://github.com/dylfrancis/aurral-pocket/issues/687)) ([@dylfrancis](https://github.com/dylfrancis)) ([695ac2c](https://github.com/dylfrancis/aurral-pocket/commit/695ac2c7cd13d945768fd51a5bedcc796ea07195))


### Bug Fixes

* **album:** offer Stop only to accounts Aurral lets stop the download ([#752](https://github.com/dylfrancis/aurral-pocket/issues/752)) ([#763](https://github.com/dylfrancis/aurral-pocket/issues/763)) ([@dylfrancis](https://github.com/dylfrancis)) ([51a627c](https://github.com/dylfrancis/aurral-pocket/commit/51a627c9b86ed1fc61cc9aa227abd606adf6fb30))
* **permissions:** gate Flows, edits and file sharing on their own permissions ([#731](https://github.com/dylfrancis/aurral-pocket/issues/731)) ([#751](https://github.com/dylfrancis/aurral-pocket/issues/751)) ([@dylfrancis](https://github.com/dylfrancis)) ([3ac3ac0](https://github.com/dylfrancis/aurral-pocket/commit/3ac3ac07e236c17925ceb3d9eec166d725995c37))

## [0.19.3](https://github.com/dylfrancis/aurral-pocket/compare/v0.19.2...v0.19.3) (2026-12-21)


### Bug Fixes

* **album:** show Re-search on albums opened from Library ([#733](https://github.com/dylfrancis/aurral-pocket/issues/733)) ([#749](https://github.com/dylfrancis/aurral-pocket/issues/749)) ([@dylfrancis](https://github.com/dylfrancis)) ([b093eee](https://github.com/dylfrancis/aurral-pocket/commit/b093eee882205df8647f35376b94756673e1070f))
* **car:** stop Android Auto from rereading the library in a loop ([#726](https://github.com/dylfrancis/aurral-pocket/issues/726)) ([#735](https://github.com/dylfrancis/aurral-pocket/issues/735)) ([@dylfrancis](https://github.com/dylfrancis)) ([f907a85](https://github.com/dylfrancis/aurral-pocket/commit/f907a855beb45f052e73081d2c5cd90c0a15cbf1))
* **cast:** reconnect to the speaker after the iPhone sleeps ([#727](https://github.com/dylfrancis/aurral-pocket/issues/727)) ([@dylfrancis](https://github.com/dylfrancis)) ([5a7bafd](https://github.com/dylfrancis/aurral-pocket/commit/5a7bafd6a1843bbd6164ff85f3ec14d17d60ee7c))
* **cast:** show the song's length while casting on Android ([#750](https://github.com/dylfrancis/aurral-pocket/issues/750)) ([@dylfrancis](https://github.com/dylfrancis)) ([b0cb8ce](https://github.com/dylfrancis/aurral-pocket/commit/b0cb8ce37862181cd6ba70d555546665cad31e05))
* **offline:** keep the saves record in a file ([#736](https://github.com/dylfrancis/aurral-pocket/issues/736)) ([#747](https://github.com/dylfrancis/aurral-pocket/issues/747)) ([@dylfrancis](https://github.com/dylfrancis)) ([76e9e27](https://github.com/dylfrancis/aurral-pocket/commit/76e9e27b8c6718d86296ef99904401957f97dd6d))
* **player:** check only the next few restored songs at launch ([#744](https://github.com/dylfrancis/aurral-pocket/issues/744)) ([@dylfrancis](https://github.com/dylfrancis)) ([2794de8](https://github.com/dylfrancis/aurral-pocket/commit/2794de8800c7c209121731ef9db1b8a169215793))
* **player:** restore the queue without waiting on the server ([#723](https://github.com/dylfrancis/aurral-pocket/issues/723)) ([#728](https://github.com/dylfrancis/aurral-pocket/issues/728)) ([@dylfrancis](https://github.com/dylfrancis)) ([0b23288](https://github.com/dylfrancis/aurral-pocket/commit/0b2328833364774b91f30ed07f54e575b8ab739c))
* **playlists:** skip songs that aren't downloaded ([#724](https://github.com/dylfrancis/aurral-pocket/issues/724)) ([@dylfrancis](https://github.com/dylfrancis)) ([eaa85b5](https://github.com/dylfrancis/aurral-pocket/commit/eaa85b554c0097467923a6583d8eec6927fe6fc7))

## [0.19.2](https://github.com/dylfrancis/aurral-pocket/compare/v0.19.1...v0.19.2) (2026-12-18)


### Bug Fixes

* **actions:** keep long titles inside the actions sheet header on Android ([#693](https://github.com/dylfrancis/aurral-pocket/issues/693)) ([#694](https://github.com/dylfrancis/aurral-pocket/issues/694)) ([@dylfrancis](https://github.com/dylfrancis)) ([0bc0539](https://github.com/dylfrancis/aurral-pocket/commit/0bc05390316d88eda86da01e6ca44c2fd4ac141d))
* **cast:** play from the server's home address on Cast devices ([#695](https://github.com/dylfrancis/aurral-pocket/issues/695)) ([@dylfrancis](https://github.com/dylfrancis)) ([d562b8a](https://github.com/dylfrancis/aurral-pocket/commit/d562b8ac0845ab7612b316621f01f6a0052e9d8f))
* **cast:** send lossless songs as MP3 320 to Cast devices through aurral.dev ([#697](https://github.com/dylfrancis/aurral-pocket/issues/697)) ([@dylfrancis](https://github.com/dylfrancis)) ([cb2d1aa](https://github.com/dylfrancis/aurral-pocket/commit/cb2d1aa6ef77c4a9c14938a4849e4d4d646c8aaf))
* **cast:** stop removing queued songs from Cast devices on Android ([#700](https://github.com/dylfrancis/aurral-pocket/issues/700)) ([#701](https://github.com/dylfrancis/aurral-pocket/issues/701)) ([@dylfrancis](https://github.com/dylfrancis)) ([53fc0e7](https://github.com/dylfrancis/aurral-pocket/commit/53fc0e7cd64cd625576a34ff4931fc5a91f5863f))
* **discover:** reread playlist pages once a download lands ([#710](https://github.com/dylfrancis/aurral-pocket/issues/710)) ([#711](https://github.com/dylfrancis/aurral-pocket/issues/711)) ([@dylfrancis](https://github.com/dylfrancis)) ([2452852](https://github.com/dylfrancis/aurral-pocket/commit/24528521ab9a4953f1358ac2fa8c1b0139bbc1fe))
* **library:** mark the playing song in every song list ([#713](https://github.com/dylfrancis/aurral-pocket/issues/713)) ([#717](https://github.com/dylfrancis/aurral-pocket/issues/717)) ([@dylfrancis](https://github.com/dylfrancis)) ([a6a61e7](https://github.com/dylfrancis/aurral-pocket/commit/a6a61e7c1cadb74c70b94a47476b54f52dd19136))
* **offline:** save songs again when Aurral replaces their file ([#707](https://github.com/dylfrancis/aurral-pocket/issues/707)) ([#712](https://github.com/dylfrancis/aurral-pocket/issues/712)) ([@dylfrancis](https://github.com/dylfrancis)) ([29ecb54](https://github.com/dylfrancis/aurral-pocket/commit/29ecb54f6a9ceb33efa5170c2c3a7cb1aef290ae))
* **player:** keep long titles inside the Connect sheet on Android ([#690](https://github.com/dylfrancis/aurral-pocket/issues/690)) ([#691](https://github.com/dylfrancis/aurral-pocket/issues/691)) ([@dylfrancis](https://github.com/dylfrancis)) ([672c68c](https://github.com/dylfrancis/aurral-pocket/commit/672c68cff6674587cce5b90443b608acc5624d3f))
* **player:** log the song changes a Cast device reports on Android ([#696](https://github.com/dylfrancis/aurral-pocket/issues/696)) ([@dylfrancis](https://github.com/dylfrancis)) ([e6632f7](https://github.com/dylfrancis/aurral-pocket/commit/e6632f76a646f9ad2afaafe4122a30c6abfd6efb))
* **player:** play on from the stream when a cached file is gone ([#699](https://github.com/dylfrancis/aurral-pocket/issues/699)) ([#702](https://github.com/dylfrancis/aurral-pocket/issues/702)) ([@dylfrancis](https://github.com/dylfrancis)) ([07aa8a3](https://github.com/dylfrancis/aurral-pocket/commit/07aa8a39bbf3e3d0e6caecee4480620671167679))
* **player:** read a playlist song's lyrics from its Library file ([#704](https://github.com/dylfrancis/aurral-pocket/issues/704)) ([#705](https://github.com/dylfrancis/aurral-pocket/issues/705)) ([@dylfrancis](https://github.com/dylfrancis)) ([5e0c24c](https://github.com/dylfrancis/aurral-pocket/commit/5e0c24c2060753e6f3791f6169bdfcd59c23ed43))

## [0.19.1](https://github.com/dylfrancis/aurral-pocket/compare/v0.19.0...v0.19.1) (2026-12-15)


### Bug Fixes

* **car:** hand Android Auto its covers through the app ([#678](https://github.com/dylfrancis/aurral-pocket/issues/678)) ([#679](https://github.com/dylfrancis/aurral-pocket/issues/679)) ([@dylfrancis](https://github.com/dylfrancis)) ([514bc6f](https://github.com/dylfrancis/aurral-pocket/commit/514bc6f7504b817245aa61d0f6bc4c4cdfc74e41))
* **player:** stay connected to other Aurral players after a pause ([#682](https://github.com/dylfrancis/aurral-pocket/issues/682)) ([#684](https://github.com/dylfrancis/aurral-pocket/issues/684)) ([@dylfrancis](https://github.com/dylfrancis)) ([f63e1fd](https://github.com/dylfrancis/aurral-pocket/commit/f63e1fd88672aeca0e2f90ab01b42eddc15986e9))

## [0.19.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.18.3...v0.19.0) (2026-12-14)


### Features

* **accounts:** switch between several servers and accounts ([#537](https://github.com/dylfrancis/aurral-pocket/issues/537)) ([#598](https://github.com/dylfrancis/aurral-pocket/issues/598)) ([@dylfrancis](https://github.com/dylfrancis)) ([e7786d9](https://github.com/dylfrancis/aurral-pocket/commit/e7786d955470838917b71e0be8677728893c7935))
* **artist:** list an artist's releases in one Discography section ([#666](https://github.com/dylfrancis/aurral-pocket/issues/666)) ([@dylfrancis](https://github.com/dylfrancis)) ([a5f41ec](https://github.com/dylfrancis/aurral-pocket/commit/a5f41ec5319bd709002ca9171a133fbf09cffad0))
* **auth:** connect to servers that ask for a client certificate ([#604](https://github.com/dylfrancis/aurral-pocket/issues/604)) ([#648](https://github.com/dylfrancis/aurral-pocket/issues/648)) ([@dylfrancis](https://github.com/dylfrancis)) ([174c838](https://github.com/dylfrancis/aurral-pocket/commit/174c83835e2814094c3d85379d0658d4ebda2d77))
* **cast:** relay songs to Cast devices through the phone on Android ([#669](https://github.com/dylfrancis/aurral-pocket/issues/669)) ([#671](https://github.com/dylfrancis/aurral-pocket/issues/671)) ([@dylfrancis](https://github.com/dylfrancis)) ([7958dba](https://github.com/dylfrancis/aurral-pocket/commit/7958dba8025a7d4df081392d95cae09d1e615e3b))
* **discord:** show the playing song on Discord ([#565](https://github.com/dylfrancis/aurral-pocket/issues/565)) ([#606](https://github.com/dylfrancis/aurral-pocket/issues/606)) ([@dylfrancis](https://github.com/dylfrancis)) ([d16f573](https://github.com/dylfrancis/aurral-pocket/commit/d16f57325a49896efb0019b604023aa9f854f60d))
* **flows:** match the web's Flows tab, flow page and Edit Flow ([#665](https://github.com/dylfrancis/aurral-pocket/issues/665)) ([@dylfrancis](https://github.com/dylfrancis)) ([a734df5](https://github.com/dylfrancis/aurral-pocket/commit/a734df50cca164384ddbcd26ac8d52e58bbe409f))
* **links:** open streaming links shared to Pocket ([#630](https://github.com/dylfrancis/aurral-pocket/issues/630)) ([#656](https://github.com/dylfrancis/aurral-pocket/issues/656)) ([@dylfrancis](https://github.com/dylfrancis)) ([98dbd5a](https://github.com/dylfrancis/aurral-pocket/commit/98dbd5a95c8c71378436e4363020e3dd8f674b02))
* **offline:** save offline songs to an SD card on Android ([#564](https://github.com/dylfrancis/aurral-pocket/issues/564)) ([#644](https://github.com/dylfrancis/aurral-pocket/issues/644)) ([@dylfrancis](https://github.com/dylfrancis)) ([98761b6](https://github.com/dylfrancis/aurral-pocket/commit/98761b65b995ec1558fac071227238d7407749fe))
* **player:** add a favorite heart to Android's media controls ([#621](https://github.com/dylfrancis/aurral-pocket/issues/621)) ([#650](https://github.com/dylfrancis/aurral-pocket/issues/650)) ([@dylfrancis](https://github.com/dylfrancis)) ([9a75d01](https://github.com/dylfrancis/aurral-pocket/commit/9a75d0138dd7df4579feb5e5d19ec3b7eaaa2d88))
* **player:** add Move Playback Here to the Aurral Devices prompt ([#673](https://github.com/dylfrancis/aurral-pocket/issues/673)) ([@dylfrancis](https://github.com/dylfrancis)) ([4b634e6](https://github.com/dylfrancis/aurral-pocket/commit/4b634e658835eba6ec09bf6716eb377762657084))
* **player:** control and hand off playback between Aurral devices ([#593](https://github.com/dylfrancis/aurral-pocket/issues/593)) ([#647](https://github.com/dylfrancis/aurral-pocket/issues/647)) ([@dylfrancis](https://github.com/dylfrancis)) ([a429f1c](https://github.com/dylfrancis/aurral-pocket/commit/a429f1c8be25e7b780c28e9d0b88c23b295f1b0a))
* **player:** offer Opus as a transcoding format on iOS ([#553](https://github.com/dylfrancis/aurral-pocket/issues/553)) ([#596](https://github.com/dylfrancis/aurral-pocket/issues/596)) ([@dylfrancis](https://github.com/dylfrancis)) ([e525164](https://github.com/dylfrancis/aurral-pocket/commit/e5251649fc233ce56213d2c617226af0818d211e))
* **player:** play added songs before the rest of the album or playlist ([#546](https://github.com/dylfrancis/aurral-pocket/issues/546)) ([#603](https://github.com/dylfrancis/aurral-pocket/issues/603)) ([@dylfrancis](https://github.com/dylfrancis)) ([d912462](https://github.com/dylfrancis/aurral-pocket/commit/d9124622fd14b5e8585cc6e7aebdf16ff76bfcce))
* **player:** play on Google Cast devices ([#511](https://github.com/dylfrancis/aurral-pocket/issues/511)) ([#592](https://github.com/dylfrancis/aurral-pocket/issues/592)) ([@dylfrancis](https://github.com/dylfrancis)) ([1bf6b80](https://github.com/dylfrancis/aurral-pocket/commit/1bf6b80bfa8f1808f30426bc9ff4716a9d2fd00a))
* **player:** turn Google Cast on only when asked ([#511](https://github.com/dylfrancis/aurral-pocket/issues/511)) ([#594](https://github.com/dylfrancis/aurral-pocket/issues/594)) ([@dylfrancis](https://github.com/dylfrancis)) ([92cfa04](https://github.com/dylfrancis/aurral-pocket/commit/92cfa0439453714f54d660bcd10ac1e7db5c9bb9))
* **player:** turn up quiet tracks by up to 6 dB ([#530](https://github.com/dylfrancis/aurral-pocket/issues/530)) ([#608](https://github.com/dylfrancis/aurral-pocket/issues/608)) ([@dylfrancis](https://github.com/dylfrancis)) ([28a7598](https://github.com/dylfrancis/aurral-pocket/commit/28a7598fd7ef28177cfaa7996dfcfb09f884ee90))
* **playlists:** add a Recommended section under a static playlist's songs ([#620](https://github.com/dylfrancis/aurral-pocket/issues/620)) ([#651](https://github.com/dylfrancis/aurral-pocket/issues/651)) ([@dylfrancis](https://github.com/dylfrancis)) ([5020d5d](https://github.com/dylfrancis/aurral-pocket/commit/5020d5d33f0a3f4a57c1bba3985ce02945cad393))
* **playlists:** sort playlists by when they were last played ([#548](https://github.com/dylfrancis/aurral-pocket/issues/548)) ([#613](https://github.com/dylfrancis/aurral-pocket/issues/613)) ([@dylfrancis](https://github.com/dylfrancis)) ([9dce5f0](https://github.com/dylfrancis/aurral-pocket/commit/9dce5f08dac17af6f49f6d2524207228e8815284))
* **search:** choose which sections search shows and their order ([#529](https://github.com/dylfrancis/aurral-pocket/issues/529)) ([#595](https://github.com/dylfrancis/aurral-pocket/issues/595)) ([@dylfrancis](https://github.com/dylfrancis)) ([93554a5](https://github.com/dylfrancis/aurral-pocket/commit/93554a5d91d1fad07f7182ed471775b6cd8b67e8))
* **search:** find Discover's Made for You and Deezer playlists in Search ([#582](https://github.com/dylfrancis/aurral-pocket/issues/582)) ([#612](https://github.com/dylfrancis/aurral-pocket/issues/612)) ([@dylfrancis](https://github.com/dylfrancis)) ([155ca29](https://github.com/dylfrancis/aurral-pocket/commit/155ca291511ca6e6e9e79142cdebe36cf56f3c86))
* **search:** focus the search bar when the Search tab is tapped again ([#607](https://github.com/dylfrancis/aurral-pocket/issues/607)) ([@dylfrancis](https://github.com/dylfrancis)) ([682daba](https://github.com/dylfrancis/aurral-pocket/commit/682daba6dee46dfb1503cc9bb0a69d1ba8c859ce))
* **share:** share songs, albums, artists and playlists as aurral.org links ([#615](https://github.com/dylfrancis/aurral-pocket/issues/615)) ([#649](https://github.com/dylfrancis/aurral-pocket/issues/649)) ([@dylfrancis](https://github.com/dylfrancis)) ([0e5309b](https://github.com/dylfrancis/aurral-pocket/commit/0e5309be59d3042ff989f1bfeb94a182fdd55101))
* **shazam:** keep each identified song in a per-account history ([#588](https://github.com/dylfrancis/aurral-pocket/issues/588)) ([#616](https://github.com/dylfrancis/aurral-pocket/issues/616)) ([@dylfrancis](https://github.com/dylfrancis)) ([ba5fda7](https://github.com/dylfrancis/aurral-pocket/commit/ba5fda72eca05a64f46e857df9feb0025f54d526))
* **tags:** show tag names without a leading # ([@dylfrancis](https://github.com/dylfrancis)) ([064d56e](https://github.com/dylfrancis/aurral-pocket/commit/064d56e033834356c5969abf2f02c5c79861abc2))


### Bug Fixes

* **activity:** share one album status read with the Library screens ([@dylfrancis](https://github.com/dylfrancis)) ([6b5d31c](https://github.com/dylfrancis/aurral-pocket/commit/6b5d31c51b570b5a680e01cfc2b156aec9dc062b))
* **album:** name the song and album on the player while a release clip plays ([@dylfrancis](https://github.com/dylfrancis)) ([643839c](https://github.com/dylfrancis/aurral-pocket/commit/643839ce2e7fb02230e3cfc29065f8fb0e99606b))
* **album:** play a compilation's clips under each song's own artist ([@dylfrancis](https://github.com/dylfrancis)) ([071935f](https://github.com/dylfrancis/aurral-pocket/commit/071935fcfabda2a3177fe09dd6a8cec455169735))
* **album:** say when an album's tracks can't load, with Try Again ([@dylfrancis](https://github.com/dylfrancis)) ([cd92a4e](https://github.com/dylfrancis/aurral-pocket/commit/cd92a4eb4345e960f23c690a384bdcae348851ce))
* **android:** build expo-network from source ([@dylfrancis](https://github.com/dylfrancis)) ([f60f9fb](https://github.com/dylfrancis/aurral-pocket/commit/f60f9fbf698168d6322a69f2e65013eedb37bf21))
* **artist:** hold the photo lookup until the Library row loads ([#638](https://github.com/dylfrancis/aurral-pocket/issues/638)) ([@dylfrancis](https://github.com/dylfrancis)) ([94c0045](https://github.com/dylfrancis/aurral-pocket/commit/94c0045e03884854efc9962cbde22af6b197794d))
* **artist:** keep the artist page's refresh control from the first render ([#643](https://github.com/dylfrancis/aurral-pocket/issues/643)) ([@dylfrancis](https://github.com/dylfrancis)) ([03d0d0c](https://github.com/dylfrancis/aurral-pocket/commit/03d0d0c56a504c75afd4f284d9eb53d5a5205821))
* **artist:** load artist photos through Aurral's artist image route ([#641](https://github.com/dylfrancis/aurral-pocket/issues/641)) ([@dylfrancis](https://github.com/dylfrancis)) ([994f550](https://github.com/dylfrancis/aurral-pocket/commit/994f550dbe999f4eda3651210f06f891bf17a893))
* **artist:** wait for iOS's header height before placing the artist photo ([#667](https://github.com/dylfrancis/aurral-pocket/issues/667)) ([@dylfrancis](https://github.com/dylfrancis)) ([959a28d](https://github.com/dylfrancis/aurral-pocket/commit/959a28ddbe9e0e3ab639f58a14af5d0973900858))
* **discord:** show the album cover Aurral finds ([#640](https://github.com/dylfrancis/aurral-pocket/issues/640)) ([@dylfrancis](https://github.com/dylfrancis)) ([f64ad0c](https://github.com/dylfrancis/aurral-pocket/commit/f64ad0c9caeeba35d07dead4888c5a77eef93a7c))
* **discover:** play Library songs in full from the charts ([#584](https://github.com/dylfrancis/aurral-pocket/issues/584)) ([#614](https://github.com/dylfrancis/aurral-pocket/issues/614)) ([@dylfrancis](https://github.com/dylfrancis)) ([4fc1d32](https://github.com/dylfrancis/aurral-pocket/commit/4fc1d3276804098630ed9db61865d5d7e8f8c93e))
* **discover:** show a playlist's requested songs as downloading ([@dylfrancis](https://github.com/dylfrancis)) ([3a6b40e](https://github.com/dylfrancis/aurral-pocket/commit/3a6b40eb6bdc9824c906c25d94118a493843bef8))
* **favorites:** play the favorites on from a tapped song ([#626](https://github.com/dylfrancis/aurral-pocket/issues/626)) ([#627](https://github.com/dylfrancis/aurral-pocket/issues/627)) ([@dylfrancis](https://github.com/dylfrancis)) ([8a16915](https://github.com/dylfrancis/aurral-pocket/commit/8a16915e70683f07f6b5ace01d57e1bab5ee6091))
* **library:** say when a block, remove or re-search fails ([@dylfrancis](https://github.com/dylfrancis)) ([e10bae8](https://github.com/dylfrancis/aurral-pocket/commit/e10bae89a77842915db470d8a6b2064af7becbe2))
* **links:** ignore a share link that comes back after it was read ([#630](https://github.com/dylfrancis/aurral-pocket/issues/630)) ([@dylfrancis](https://github.com/dylfrancis)) ([691fe33](https://github.com/dylfrancis/aurral-pocket/commit/691fe33be23e45f830e90662c02730042ea8fcb0))
* **links:** keep a link from opening again when Android restores Pocket ([#630](https://github.com/dylfrancis/aurral-pocket/issues/630)) ([@dylfrancis](https://github.com/dylfrancis)) ([3379d59](https://github.com/dylfrancis/aurral-pocket/commit/3379d59311e056c061e60732eea1440dcad78dd9))
* **native:** harden stream recovery, Shazam and CarPlay, and add a player log ([#599](https://github.com/dylfrancis/aurral-pocket/issues/599), [#600](https://github.com/dylfrancis/aurral-pocket/issues/600), [#601](https://github.com/dylfrancis/aurral-pocket/issues/601)) ([#602](https://github.com/dylfrancis/aurral-pocket/issues/602)) ([@dylfrancis](https://github.com/dylfrancis)) ([edf4c56](https://github.com/dylfrancis/aurral-pocket/commit/edf4c564a7167797714b8646af448e61ac2e8ca2))
* **navigation:** open on the bar's first tab without showing Discover first ([#658](https://github.com/dylfrancis/aurral-pocket/issues/658)) ([@dylfrancis](https://github.com/dylfrancis)) ([49ed355](https://github.com/dylfrancis/aurral-pocket/commit/49ed3552b2e74a4e65e658c1d73a790bb733cf3a))
* **player:** keep playback and prefetch going on weak connections ([#657](https://github.com/dylfrancis/aurral-pocket/issues/657)) ([#672](https://github.com/dylfrancis/aurral-pocket/issues/672)) ([@dylfrancis](https://github.com/dylfrancis)) ([3c97cbe](https://github.com/dylfrancis/aurral-pocket/commit/3c97cbe37d34683897a6c9ace320c158d185e73b))
* **player:** open Now Playing from the gap above the iOS tab bar ([#668](https://github.com/dylfrancis/aurral-pocket/issues/668)) ([@dylfrancis](https://github.com/dylfrancis)) ([20ebc70](https://github.com/dylfrancis/aurral-pocket/commit/20ebc7090e56bf408edc897c737cbee7b6637820))
* **player:** play a finished queue's last song from where it was scrubbed ([#609](https://github.com/dylfrancis/aurral-pocket/issues/609)) ([#611](https://github.com/dylfrancis/aurral-pocket/issues/611)) ([@dylfrancis](https://github.com/dylfrancis)) ([30731f4](https://github.com/dylfrancis/aurral-pocket/commit/30731f4f9321b3cc2658a82a9718d805c1f809c8))
* **player:** read a conversion to its end on iOS ([#605](https://github.com/dylfrancis/aurral-pocket/issues/605)) ([@alexalex89](https://github.com/alexalex89)) ([4275a0d](https://github.com/dylfrancis/aurral-pocket/commit/4275a0df6b2a617a5db01e92bb70b5071a9b0aa1))
* **player:** stream conversions from plain http servers on iOS ([#597](https://github.com/dylfrancis/aurral-pocket/issues/597)) ([@dylfrancis](https://github.com/dylfrancis)) ([2177b65](https://github.com/dylfrancis/aurral-pocket/commit/2177b6552fef8323c2acc4e4d0bc3856854da19b))
* **playlists:** favorite playlist songs by the id Aurral sends ([#655](https://github.com/dylfrancis/aurral-pocket/issues/655)) ([@dylfrancis](https://github.com/dylfrancis)) ([ed948be](https://github.com/dylfrancis/aurral-pocket/commit/ed948be38e7a2f71b4bff2e01b90f8899b556ee1))
* **playlists:** list saved playlists when offline ([#652](https://github.com/dylfrancis/aurral-pocket/issues/652)) ([#653](https://github.com/dylfrancis/aurral-pocket/issues/653)) ([@dylfrancis](https://github.com/dylfrancis)) ([c1079b7](https://github.com/dylfrancis/aurral-pocket/commit/c1079b754b9bff1c7ea30bb1020bef6887f19b2f))
* **playlists:** write playlist play times in the order they were recorded ([@dylfrancis](https://github.com/dylfrancis)) ([0b368a9](https://github.com/dylfrancis/aurral-pocket/commit/0b368a9fd545a7ae4187a823aebe240e0b1eb979))
* **ui:** tint the playing song's title in the darker brand green ([@dylfrancis](https://github.com/dylfrancis)) ([22b1417](https://github.com/dylfrancis/aurral-pocket/commit/22b1417c8d082a1bb2ed5a2cebf9c3be9457c6ab))

## [0.18.3](https://github.com/dylfrancis/aurral-pocket/compare/v0.18.2...v0.18.3) (2026-12-07)


### Bug Fixes

* **activity:** review an album's tracks from its row ([#570](https://github.com/dylfrancis/aurral-pocket/issues/570)) ([#586](https://github.com/dylfrancis/aurral-pocket/issues/586)) ([9ffb6a9](https://github.com/dylfrancis/aurral-pocket/commit/9ffb6a952677637fd4804796068f4bda76d84bbe))
* **car:** show whether shuffle is on in CarPlay ([#567](https://github.com/dylfrancis/aurral-pocket/issues/567)) ([#581](https://github.com/dylfrancis/aurral-pocket/issues/581)) ([b9d0f7d](https://github.com/dylfrancis/aurral-pocket/commit/b9d0f7d38914a6eede8c18278ec369e62f0b8d0d))
* **ios:** keep pages in place as they open ([#569](https://github.com/dylfrancis/aurral-pocket/issues/569)) ([#585](https://github.com/dylfrancis/aurral-pocket/issues/585)) ([03cc71d](https://github.com/dylfrancis/aurral-pocket/commit/03cc71df66bf3933eb428137cf0271a57fa1f51d))
* **ios:** keep the safe area when the tabs mount during sign-in ([#566](https://github.com/dylfrancis/aurral-pocket/issues/566)) ([#579](https://github.com/dylfrancis/aurral-pocket/issues/579)) ([f64a3ee](https://github.com/dylfrancis/aurral-pocket/commit/f64a3eeac36e6f71b577fb56d7e62b8bb496eec1))
* **player:** resume a dropped conversion stream where it stopped ([#568](https://github.com/dylfrancis/aurral-pocket/issues/568)) ([#583](https://github.com/dylfrancis/aurral-pocket/issues/583)) ([4558aab](https://github.com/dylfrancis/aurral-pocket/commit/4558aabcf138097c0fd5de68a02281a9109f687f))

## [0.18.2](https://github.com/dylfrancis/aurral-pocket/compare/v0.18.1...v0.18.2) (2026-12-04)


### Bug Fixes

* **activity:** play review previews through the player ([#558](https://github.com/dylfrancis/aurral-pocket/issues/558)) ([#562](https://github.com/dylfrancis/aurral-pocket/issues/562)) ([6f070fa](https://github.com/dylfrancis/aurral-pocket/commit/6f070faa2fbf6554860bdaac5f6eb8205aae984f))
* **car:** make room in CarPlay's stack before pushing past its depth limit ([#555](https://github.com/dylfrancis/aurral-pocket/issues/555)) ([f443a6a](https://github.com/dylfrancis/aurral-pocket/commit/f443a6a4093da604bc8c8b55ad922f1e90ef53e6))
* **player:** mount the queue's row menus only once rows come to rest ([#547](https://github.com/dylfrancis/aurral-pocket/issues/547)) ([#552](https://github.com/dylfrancis/aurral-pocket/issues/552)) ([569f719](https://github.com/dylfrancis/aurral-pocket/commit/569f71971cfcf9e48265626b89b7cb08d44ea9c1))
* **player:** stream a song's conversion while Aurral makes it ([#549](https://github.com/dylfrancis/aurral-pocket/issues/549)) ([#556](https://github.com/dylfrancis/aurral-pocket/issues/556)) ([4461fd6](https://github.com/dylfrancis/aurral-pocket/commit/4461fd688a3e858b8f6cf25ec90770c73a307872))
* **playlists:** mount Edit Playlist's row menus only once rows come to rest ([#547](https://github.com/dylfrancis/aurral-pocket/issues/547)) ([#550](https://github.com/dylfrancis/aurral-pocket/issues/550)) ([527de9e](https://github.com/dylfrancis/aurral-pocket/commit/527de9e9d70915c2404f525b7ce89d63f1492bb0))

## [0.18.1](https://github.com/dylfrancis/aurral-pocket/compare/v0.18.0...v0.18.1) (2026-12-03)


### Bug Fixes

* **offline:** draw only the visible rows on the Offline screen ([#538](https://github.com/dylfrancis/aurral-pocket/issues/538)) ([#541](https://github.com/dylfrancis/aurral-pocket/issues/541)) ([10e126f](https://github.com/dylfrancis/aurral-pocket/commit/10e126fa734a42f4a82ffd4549584701f6478693))
* **player:** treat Wi-Fi in Low Data Mode as cellular on iOS ([#540](https://github.com/dylfrancis/aurral-pocket/issues/540)) ([#543](https://github.com/dylfrancis/aurral-pocket/issues/543)) ([d3339af](https://github.com/dylfrancis/aurral-pocket/commit/d3339af55f0f93ba5b2b9485fe29b8b051770a00))

## [0.18.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.17.1...v0.18.0) (2026-12-02)


### Features

* **activity:** preview a download awaiting review from its row ([#493](https://github.com/dylfrancis/aurral-pocket/issues/493)) ([#527](https://github.com/dylfrancis/aurral-pocket/issues/527)) ([750d46e](https://github.com/dylfrancis/aurral-pocket/commit/750d46ec5c3e237302b7e37f125db83b2cf5e244))
* **auth:** rotate the Get Started headline's verb ([#477](https://github.com/dylfrancis/aurral-pocket/issues/477)) ([c3430e0](https://github.com/dylfrancis/aurral-pocket/commit/c3430e08de4f4131f3e5fdad83568069ad9a4d34))
* **car:** browse and play the Library in CarPlay and Android Auto ([#410](https://github.com/dylfrancis/aurral-pocket/issues/410)) ([#417](https://github.com/dylfrancis/aurral-pocket/issues/417)) ([00e1194](https://github.com/dylfrancis/aurral-pocket/commit/00e1194808773d09d34b8bf23472c5f7477280ec))
* **library:** add Go to Album and Go to Artist to the song sheet ([#489](https://github.com/dylfrancis/aurral-pocket/issues/489)) ([#524](https://github.com/dylfrancis/aurral-pocket/issues/524)) ([ca88af2](https://github.com/dylfrancis/aurral-pocket/commit/ca88af2403c76ce5f18405f976d9954b659fa00f))
* **library:** add one song to the Library from song rows ([#481](https://github.com/dylfrancis/aurral-pocket/issues/481)) ([#522](https://github.com/dylfrancis/aurral-pocket/issues/522)) ([eeab643](https://github.com/dylfrancis/aurral-pocket/commit/eeab643b2096c63922d9bf07517518369e8db8a8))
* **library:** mark favorites and saved songs on song rows ([#496](https://github.com/dylfrancis/aurral-pocket/issues/496)) ([#531](https://github.com/dylfrancis/aurral-pocket/issues/531)) ([f9aa711](https://github.com/dylfrancis/aurral-pocket/commit/f9aa7110e16e1ca27a611c035a649f10de3b8479))
* **library:** swipe a song row to play it next or add it to the queue ([#495](https://github.com/dylfrancis/aurral-pocket/issues/495)) ([#533](https://github.com/dylfrancis/aurral-pocket/issues/533)) ([88be1d7](https://github.com/dylfrancis/aurral-pocket/commit/88be1d7d6bfc8ea1c816000a9f78a846aa12ac8a))
* **navigation:** choose which tabs the tab bar shows and their order ([#501](https://github.com/dylfrancis/aurral-pocket/issues/501)) ([#536](https://github.com/dylfrancis/aurral-pocket/issues/536)) ([aa15378](https://github.com/dylfrancis/aurral-pocket/commit/aa153780ea22d190571fb7660e7934602fdcc2e8))
* **offline:** keep lyrics with songs saved offline ([#494](https://github.com/dylfrancis/aurral-pocket/issues/494)) ([#528](https://github.com/dylfrancis/aurral-pocket/issues/528)) ([48e94ac](https://github.com/dylfrancis/aurral-pocket/commit/48e94acc2613edddc287a5766e86699796d5b65d))
* **offline:** save songs offline at a chosen quality ([#499](https://github.com/dylfrancis/aurral-pocket/issues/499)) ([#534](https://github.com/dylfrancis/aurral-pocket/issues/534)) ([4428455](https://github.com/dylfrancis/aurral-pocket/commit/4428455134d8af14a1cc1a64089c3c73d1a21397))
* **player:** drag, move and swipe away songs in song queue ([#486](https://github.com/dylfrancis/aurral-pocket/issues/486)) ([#518](https://github.com/dylfrancis/aurral-pocket/issues/518)) ([0205c27](https://github.com/dylfrancis/aurral-pocket/commit/0205c27dd95c3585704698550bd6502951bfbfbd))
* **player:** send plays held offline when the connection returns ([#500](https://github.com/dylfrancis/aurral-pocket/issues/500)) ([#532](https://github.com/dylfrancis/aurral-pocket/issues/532)) ([0d6a60b](https://github.com/dylfrancis/aurral-pocket/commit/0d6a60b478c59f17be54aab95527659b86352cbd))
* **playlists:** drag and move songs in Edit Playlist ([#467](https://github.com/dylfrancis/aurral-pocket/issues/467)) ([#502](https://github.com/dylfrancis/aurral-pocket/issues/502)) ([740d972](https://github.com/dylfrancis/aurral-pocket/commit/740d972c2c646528a056e6a1d7f3404eb5a6fd08))
* **playlists:** sort playlists and list Add to Playlist in the same order ([#479](https://github.com/dylfrancis/aurral-pocket/issues/479)) ([#506](https://github.com/dylfrancis/aurral-pocket/issues/506)) ([7072a55](https://github.com/dylfrancis/aurral-pocket/commit/7072a55de1bea7b253f312c8e7909c2b431508d0))
* **tailscale:** reach a server through the app's own Tailscale node ([#436](https://github.com/dylfrancis/aurral-pocket/issues/436)) ([#498](https://github.com/dylfrancis/aurral-pocket/issues/498)) ([c5c43ca](https://github.com/dylfrancis/aurral-pocket/commit/c5c43cabcb96d51d6ef156c245ab0282f83d181a))


### Bug Fixes

* **artist:** cap the artist photo's height on wide screens ([#491](https://github.com/dylfrancis/aurral-pocket/issues/491)) ([#523](https://github.com/dylfrancis/aurral-pocket/issues/523)) ([60cb2ea](https://github.com/dylfrancis/aurral-pocket/commit/60cb2ea5306aec93668bc6e30818564e4b81e828))
* **auth:** refresh the signed-in user's permissions from the server ([#512](https://github.com/dylfrancis/aurral-pocket/issues/512)) ([#515](https://github.com/dylfrancis/aurral-pocket/issues/515)) ([af1e9c5](https://github.com/dylfrancis/aurral-pocket/commit/af1e9c5474f21701191fbdda4227575c68f0a943))
* **library:** keep track numbers past 99 on one line ([#497](https://github.com/dylfrancis/aurral-pocket/issues/497)) ([#525](https://github.com/dylfrancis/aurral-pocket/issues/525)) ([c329f83](https://github.com/dylfrancis/aurral-pocket/commit/c329f83067041072a23ae528bde603b4161e7991))
* **offline:** keep saving with the screen locked or Pocket closed ([#510](https://github.com/dylfrancis/aurral-pocket/issues/510)) ([#519](https://github.com/dylfrancis/aurral-pocket/issues/519)) ([e610963](https://github.com/dylfrancis/aurral-pocket/commit/e6109637cd1ff5f2b3eca7f2bfd6e07c2af4dda4))
* **player:** open the playing song's own artist from now playing ([#516](https://github.com/dylfrancis/aurral-pocket/issues/516)) ([#526](https://github.com/dylfrancis/aurral-pocket/issues/526)) ([e3608fe](https://github.com/dylfrancis/aurral-pocket/commit/e3608feb2bc02e2f2be33e85ac42dceb7ea225f7))
* **player:** retry a failed conversion instead of playing the original ([#507](https://github.com/dylfrancis/aurral-pocket/issues/507)) ([#514](https://github.com/dylfrancis/aurral-pocket/issues/514)) ([e599ae1](https://github.com/dylfrancis/aurral-pocket/commit/e599ae1b56312cdb6eb2b4862efd7798f2ae6341))
* **player:** shuffle the songs above the started one too ([#505](https://github.com/dylfrancis/aurral-pocket/issues/505)) ([#508](https://github.com/dylfrancis/aurral-pocket/issues/508)) ([64b8ad3](https://github.com/dylfrancis/aurral-pocket/commit/64b8ad3ec9f80c4787a1d2b0fce5b75a6dae19c4))
* **ui:** show each action with the same icon in every menu ([#513](https://github.com/dylfrancis/aurral-pocket/issues/513)) ([#520](https://github.com/dylfrancis/aurral-pocket/issues/520)) ([414cfd4](https://github.com/dylfrancis/aurral-pocket/commit/414cfd4802ea1da0438a1f941b11c56c4f7e4b64))

## [0.17.1](https://github.com/dylfrancis/aurral-pocket/compare/v0.17.0...v0.17.1) (2026-11-25)


### Bug Fixes

* **album:** list the songs an album is missing and count them ([#482](https://github.com/dylfrancis/aurral-pocket/issues/482)) ([3cf94c5](https://github.com/dylfrancis/aurral-pocket/commit/3cf94c59cc254a433849975f62568b8cca7280f1))
* **android:** mark Wi-Fi and a portrait screen as optional hardware ([#469](https://github.com/dylfrancis/aurral-pocket/issues/469)) ([8e9f796](https://github.com/dylfrancis/aurral-pocket/commit/8e9f7964960a1f761673b07936706620b440ba7e))
* **android:** trust user-installed CAs ([#473](https://github.com/dylfrancis/aurral-pocket/issues/473)) ([cf49610](https://github.com/dylfrancis/aurral-pocket/commit/cf496109d36d891d1fab92ea659dfc69b507d1ba))
* **ios:** set the status bar style on the root stack screens ([#476](https://github.com/dylfrancis/aurral-pocket/issues/476)) ([3008c33](https://github.com/dylfrancis/aurral-pocket/commit/3008c33a7bf8fc8c08af8918c3f6efe0e9907332))
* **layout:** keep screens clear of the iPhone Duo side rail ([#462](https://github.com/dylfrancis/aurral-pocket/issues/462)) ([#485](https://github.com/dylfrancis/aurral-pocket/issues/485)) ([814001f](https://github.com/dylfrancis/aurral-pocket/commit/814001ffb27e141e05c92b5933484e36b9ae95c0))
* **player:** turn shuffle off from Play buttons ([#483](https://github.com/dylfrancis/aurral-pocket/issues/483)) ([137c3a4](https://github.com/dylfrancis/aurral-pocket/commit/137c3a453ae85073c5ddca0c01e31655483fdabc))
* **shazam:** bump Retrofit to 2.11.0 for Android release builds ([#475](https://github.com/dylfrancis/aurral-pocket/issues/475)) ([#478](https://github.com/dylfrancis/aurral-pocket/issues/478)) ([12f7627](https://github.com/dylfrancis/aurral-pocket/commit/12f7627956ed9e4206423408346dfb1117ad72fd))
* **shazam:** pause playback while listening ([#474](https://github.com/dylfrancis/aurral-pocket/issues/474)) ([#480](https://github.com/dylfrancis/aurral-pocket/issues/480)) ([82dfe87](https://github.com/dylfrancis/aurral-pocket/commit/82dfe87f4cdf657d6a910acbbeba4d375dd3c99a))

## [0.17.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.16.0...v0.17.0) (2026-11-24)


### Features

* **actions:** open album and artist actions with a long press ([#449](https://github.com/dylfrancis/aurral-pocket/issues/449)) ([9063dc5](https://github.com/dylfrancis/aurral-pocket/commit/9063dc59ab4233a845e1ef2874f71b8cfa28ca0b))
* **album:** mark an album's popular tracks with a flame ([#450](https://github.com/dylfrancis/aurral-pocket/issues/450)) ([686103d](https://github.com/dylfrancis/aurral-pocket/commit/686103dad9e0949993b9b13526c9bd9670c70f51))
* **album:** show each song's artist under its title ([#455](https://github.com/dylfrancis/aurral-pocket/issues/455)) ([7a87bd9](https://github.com/dylfrancis/aurral-pocket/commit/7a87bd9ed1b8f72b55fccb5708644b431d1a2e68))
* **artist:** add Most Played, Favorites and All Songs pills to the artist page ([#451](https://github.com/dylfrancis/aurral-pocket/issues/451)) ([#460](https://github.com/dylfrancis/aurral-pocket/issues/460)) ([944f82c](https://github.com/dylfrancis/aurral-pocket/commit/944f82c31797f5f74d2d5252f07901fc299eb66f))
* **artist:** list five top tracks with Show All for the rest ([#445](https://github.com/dylfrancis/aurral-pocket/issues/445)) ([217b191](https://github.com/dylfrancis/aurral-pocket/commit/217b19184bfc80ebd5b05e6a7f7c1981206bc72a))
* **artist:** match top tracks to the Library by recording MBID ([#450](https://github.com/dylfrancis/aurral-pocket/issues/450)) ([5b01c49](https://github.com/dylfrancis/aurral-pocket/commit/5b01c493e89de2ac5bc65de22cc026723a40a821))
* **artist:** show each release's listener count on its card ([#450](https://github.com/dylfrancis/aurral-pocket/issues/450)) ([e644182](https://github.com/dylfrancis/aurral-pocket/commit/e644182eb7458ed7b1c467efb86d9848d75c3bb4))
* **artist:** show the artist's listener count under the name ([#450](https://github.com/dylfrancis/aurral-pocket/issues/450)) ([fe924c6](https://github.com/dylfrancis/aurral-pocket/commit/fe924c6da42ed06299cc3a54375e275b824f6037))
* **auth:** put SSO first on the sign-in screen ([#411](https://github.com/dylfrancis/aurral-pocket/issues/411)) ([#427](https://github.com/dylfrancis/aurral-pocket/issues/427)) ([b061a37](https://github.com/dylfrancis/aurral-pocket/commit/b061a376f915a20b804bcea46c91718b747c5439))
* **discover:** add the web's Releases page behind View All ([#440](https://github.com/dylfrancis/aurral-pocket/issues/440)) ([dd00a2d](https://github.com/dylfrancis/aurral-pocket/commit/dd00a2d6e1d35e42db81aa7ad374eaba9944e06c))
* **discover:** fill Trending Artists from the artist chart ([3d2a35a](https://github.com/dylfrancis/aurral-pocket/commit/3d2a35ac7c90b4937d70b84eac34bb6f261f2a91))
* **discover:** lay out Shows Near You like the web's feed ([#439](https://github.com/dylfrancis/aurral-pocket/issues/439)) ([f01f263](https://github.com/dylfrancis/aurral-pocket/commit/f01f263193040545234ebd56f551cee460bd000e))
* **flow:** add flow tracks to the Library from their menus ([#421](https://github.com/dylfrancis/aurral-pocket/issues/421)) ([#432](https://github.com/dylfrancis/aurral-pocket/issues/432)) ([58a467b](https://github.com/dylfrancis/aurral-pocket/commit/58a467b848a9c272dd92a9c68103a71cca0887b4))
* **library:** delete a song from the Library from its menus ([#424](https://github.com/dylfrancis/aurral-pocket/issues/424)) ([#437](https://github.com/dylfrancis/aurral-pocket/issues/437)) ([5f60127](https://github.com/dylfrancis/aurral-pocket/commit/5f60127dc894ad404c46e73f948414faa5c42daa))
* **library:** sort Favorites, newest favorite first by default ([#423](https://github.com/dylfrancis/aurral-pocket/issues/423)) ([#433](https://github.com/dylfrancis/aurral-pocket/issues/433)) ([3d4a2a2](https://github.com/dylfrancis/aurral-pocket/commit/3d4a2a2d0e6d3caeaf472123a62395c3fd57407b))
* **offline:** save Favorites to the phone and keep saved playlists updated ([#448](https://github.com/dylfrancis/aurral-pocket/issues/448)) ([#461](https://github.com/dylfrancis/aurral-pocket/issues/461)) ([3d3b0f0](https://github.com/dylfrancis/aurral-pocket/commit/3d3b0f0bb1cb4f76acfce130cd16667d31300fc4))
* **player:** close the player into the mini player and open it out of it ([f443548](https://github.com/dylfrancis/aurral-pocket/commit/f44354876e9dcfefc2af43b5a86d865334d221e5))
* **player:** draw the iOS repeat button with SF Symbols ([#463](https://github.com/dylfrancis/aurral-pocket/issues/463)) ([e519e72](https://github.com/dylfrancis/aurral-pocket/commit/e519e72b91f0081937fbbeff7ebb8b96419a4b06))
* **player:** favorite the playing track from the iOS lock screen ([#429](https://github.com/dylfrancis/aurral-pocket/issues/429)) ([#430](https://github.com/dylfrancis/aurral-pocket/issues/430)) ([a99bc69](https://github.com/dylfrancis/aurral-pocket/commit/a99bc697275d7c0bd68db07493a8707a35c50731))
* **player:** send now playing when a track starts ([#454](https://github.com/dylfrancis/aurral-pocket/issues/454)) ([fe3f7c6](https://github.com/dylfrancis/aurral-pocket/commit/fe3f7c66f5dfb00f5b2b24f7964658f081862472))
* **player:** show and switch the audio output on Now Playing ([#422](https://github.com/dylfrancis/aurral-pocket/issues/422)) ([#438](https://github.com/dylfrancis/aurral-pocket/issues/438)) ([3e6182e](https://github.com/dylfrancis/aurral-pocket/commit/3e6182eba03026ed36766a36f60cd1819517c60c))
* **player:** skip tracks by swiping the cover ([#419](https://github.com/dylfrancis/aurral-pocket/issues/419)) ([#431](https://github.com/dylfrancis/aurral-pocket/issues/431)) ([466ebc8](https://github.com/dylfrancis/aurral-pocket/commit/466ebc81198511d00b6f5b4355325d8643bdbef3))
* **search:** preview catalog songs you don't own ([#450](https://github.com/dylfrancis/aurral-pocket/issues/450)) ([f7c560e](https://github.com/dylfrancis/aurral-pocket/commit/f7c560ea603c18039a95cbf2c0745f1904ba3c41))
* **siri:** play Library music with Siri ([#380](https://github.com/dylfrancis/aurral-pocket/issues/380)) ([#414](https://github.com/dylfrancis/aurral-pocket/issues/414)) ([41a2050](https://github.com/dylfrancis/aurral-pocket/commit/41a20503c9d8c8056abe52c95958dc096f2fc2e6))


### Bug Fixes

* **album:** draw the popular flame as an outline ([#450](https://github.com/dylfrancis/aurral-pocket/issues/450)) ([09b0cda](https://github.com/dylfrancis/aurral-pocket/commit/09b0cdab56d5625c7492090ed1cc86fc291b7c20))
* **album:** give song rows more vertical padding ([7e5def9](https://github.com/dylfrancis/aurral-pocket/commit/7e5def990a3a4957c9e565614e65edd505fa8380))
* **album:** raise song titles to 16pt in album track lists ([2720ab1](https://github.com/dylfrancis/aurral-pocket/commit/2720ab1a245860e044a64b7bda5b711417ee14ce))
* **artist:** open Library artists that have no MBID ([#425](https://github.com/dylfrancis/aurral-pocket/issues/425)) ([#434](https://github.com/dylfrancis/aurral-pocket/issues/434)) ([0cd48a1](https://github.com/dylfrancis/aurral-pocket/commit/0cd48a10f4ce123995c1f0ff778d2c78386cafe2))
* **auth:** check the session with Aurral before opening Session Expired ([#459](https://github.com/dylfrancis/aurral-pocket/issues/459)) ([#464](https://github.com/dylfrancis/aurral-pocket/issues/464)) ([12adb40](https://github.com/dylfrancis/aurral-pocket/commit/12adb4094c2c05b622d3cae6a1070dc3a85708a1))
* **auth:** run SSO sign-in in the system auth sheet ([#412](https://github.com/dylfrancis/aurral-pocket/issues/412)) ([#426](https://github.com/dylfrancis/aurral-pocket/issues/426)) ([478455b](https://github.com/dylfrancis/aurral-pocket/commit/478455b2c5315592fabf85cec3c74dde8321712b))
* **library:** load an archive cover's original when its thumbnail is missing ([7b31fc5](https://github.com/dylfrancis/aurral-pocket/commit/7b31fc5ded80a9d86c5505c03e8287571a78069a))
* **player:** center the cover and space out the toolbar on tall screens ([86bde69](https://github.com/dylfrancis/aurral-pocket/commit/86bde69f6706ac7a3f3c03c18347b6214a76cdf3))
* **player:** fill the heart for playlist songs already in the Library ([#447](https://github.com/dylfrancis/aurral-pocket/issues/447)) ([#456](https://github.com/dylfrancis/aurral-pocket/issues/456)) ([c2bd20c](https://github.com/dylfrancis/aurral-pocket/commit/c2bd20c318af9ef2aa2f1afcd427f3a184d52931))
* **player:** keep the screen on while lyrics play ([#446](https://github.com/dylfrancis/aurral-pocket/issues/446)) ([#453](https://github.com/dylfrancis/aurral-pocket/issues/453)) ([ee650ee](https://github.com/dylfrancis/aurral-pocket/commit/ee650eec5f42d7fbe16aec65e02e03dc293203f9))
* **previews:** send the session token with clip URLs ([#450](https://github.com/dylfrancis/aurral-pocket/issues/450)) ([a6512a1](https://github.com/dylfrancis/aurral-pocket/commit/a6512a1e3b5265483d0445f6682865587ac0fb31))
* **search:** keep the full results on screen when Search is pressed ([#420](https://github.com/dylfrancis/aurral-pocket/issues/420)) ([#428](https://github.com/dylfrancis/aurral-pocket/issues/428)) ([c21629e](https://github.com/dylfrancis/aurral-pocket/commit/c21629e4ae2b0eba0636c1fc17cf1979bef080d5))

## [0.16.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.15.0...v0.16.0) (2026-11-19)


### Features

* **activity:** group the queue by cause, and cancel or pause it ([#365](https://github.com/dylfrancis/aurral-pocket/issues/365)) ([#395](https://github.com/dylfrancis/aurral-pocket/issues/395)) ([ffe9edd](https://github.com/dylfrancis/aurral-pocket/commit/ffe9edd27dc750aa5e9d6a4f478598dd8f372079))
* **album:** pick an edition from the ⋯ menu ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([5a848ba](https://github.com/dylfrancis/aurral-pocket/commit/5a848bab9c83a4bbcd820ee145c060f705420140))
* **artist:** merge In Library and monitoring into one capsule, add Play and Shuffle ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([078d700](https://github.com/dylfrancis/aurral-pocket/commit/078d7007a8aa3c6920a94b3fab51601c9d269660))
* **artist:** play top tracks from the Library as one queue ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([c9b716d](https://github.com/dylfrancis/aurral-pocket/commit/c9b716dbbd684417c9e9cf64c35be4f40c794298))
* **connect:** require Aurral's app API version 2 ([#309](https://github.com/dylfrancis/aurral-pocket/issues/309)) ([#371](https://github.com/dylfrancis/aurral-pocket/issues/371)) ([d52a791](https://github.com/dylfrancis/aurral-pocket/commit/d52a79125398e85edf8886cb27b0d88a838cb604))
* **discover:** add Made for You to Discover and the Playlists tab ([#362](https://github.com/dylfrancis/aurral-pocket/issues/362)) ([#392](https://github.com/dylfrancis/aurral-pocket/issues/392)) ([d562538](https://github.com/dylfrancis/aurral-pocket/commit/d562538c6e77884b4061f4c70c33355f16ceafa4))
* **discover:** add Your Radio and play buttons on Made for You ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([662d7f3](https://github.com/dylfrancis/aurral-pocket/commit/662d7f32e92f3d075947d96544fb36c309e75234))
* **discover:** drop the daily mix line and updated date from For You ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([13d8176](https://github.com/dylfrancis/aurral-pocket/commit/13d817627bddcd6f13d44c15e2bf51ca92e9fafc))
* **discover:** drop the in-library mark from Recently Added ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([3f00430](https://github.com/dylfrancis/aurral-pocket/commit/3f004304baca003431c80cf368d195732c20031a))
* **discover:** lay out mixes and Browse playlists like an album ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([7b3e76a](https://github.com/dylfrancis/aurral-pocket/commit/7b3e76aa96d61efac7c0f3fcd596cadce309ba21))
* **library:** add Play and Shuffle to Favorites, genres and Offline ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([8588e16](https://github.com/dylfrancis/aurral-pocket/commit/8588e1642f97ef5f09f492ed2f0dddf851a2da84))
* **library:** add Shuffle Library and album rails to the Library home ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([8e4c05e](https://github.com/dylfrancis/aurral-pocket/commit/8e4c05e27cee26e42477fb89bba6e4d6d166e79e))
* **library:** monitor artists with default or custom rules ([#368](https://github.com/dylfrancis/aurral-pocket/issues/368)) ([#398](https://github.com/dylfrancis/aurral-pocket/issues/398)) ([c537c94](https://github.com/dylfrancis/aurral-pocket/commit/c537c9461a32c54cf0e14c7c51a31146b173edcb))
* **library:** pick an album's edition ([#364](https://github.com/dylfrancis/aurral-pocket/issues/364)) ([#394](https://github.com/dylfrancis/aurral-pocket/issues/394)) ([b1f16a7](https://github.com/dylfrancis/aurral-pocket/commit/b1f16a7b8ab8814b596558c518471ae84aec8019))
* **library:** search the Library from Library home ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([#405](https://github.com/dylfrancis/aurral-pocket/issues/405)) ([f8579e2](https://github.com/dylfrancis/aurral-pocket/commit/f8579e25b97d711c58bf93108c0023949e68ca26))
* **library:** show disc headings on multi-disc albums ([#367](https://github.com/dylfrancis/aurral-pocket/issues/367)) ([#397](https://github.com/dylfrancis/aurral-pocket/issues/397)) ([bbf0003](https://github.com/dylfrancis/aurral-pocket/commit/bbf0003ee8da5601dfb56843e44e934bcd06e7e4))
* **library:** sort and filter the Library, and add a Songs list ([#363](https://github.com/dylfrancis/aurral-pocket/issues/363)) ([#393](https://github.com/dylfrancis/aurral-pocket/issues/393)) ([0fd6cf2](https://github.com/dylfrancis/aurral-pocket/commit/0fd6cf243db0739fd6b0668d6b5c1bb5ce96c27d))
* **live:** add a WebSocket client for Aurral's live channels ([#357](https://github.com/dylfrancis/aurral-pocket/issues/357)) ([#387](https://github.com/dylfrancis/aurral-pocket/issues/387)) ([00c95ed](https://github.com/dylfrancis/aurral-pocket/commit/00c95ed5872733c6d579589b033a570e296ef3fa))
* **live:** push playlist, library and discovery updates over the socket ([#370](https://github.com/dylfrancis/aurral-pocket/issues/370)) ([#400](https://github.com/dylfrancis/aurral-pocket/issues/400)) ([c6efd8c](https://github.com/dylfrancis/aurral-pocket/commit/c6efd8c5dd80cadbaaa0a1e19a46dc740dd0d790))
* **player:** dim the Now Playing title and artist while pressed ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([2e71fc1](https://github.com/dylfrancis/aurral-pocket/commit/2e71fc16c1b78552b69c46138b7a639324c37fd8))
* **player:** level loud tracks with Aurral's loudness ([#361](https://github.com/dylfrancis/aurral-pocket/issues/361)) ([#391](https://github.com/dylfrancis/aurral-pocket/issues/391)) ([b0121c5](https://github.com/dylfrancis/aurral-pocket/commit/b0121c5e07897cd22855353cf99b6bf8aee01ccc))
* **player:** open the album from the Now Playing title ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([6db101a](https://github.com/dylfrancis/aurral-pocket/commit/6db101af945408a49a51f8802d79bd60e423bc2e))
* **player:** show synced lyrics on Now Playing ([#358](https://github.com/dylfrancis/aurral-pocket/issues/358)) ([#388](https://github.com/dylfrancis/aurral-pocket/issues/388)) ([2815caf](https://github.com/dylfrancis/aurral-pocket/commit/2815caf6c57cf9501092d1642e4c42fa57a3597b))
* **player:** start radio from a track, album or artist ([#359](https://github.com/dylfrancis/aurral-pocket/issues/359)) ([#389](https://github.com/dylfrancis/aurral-pocket/issues/389)) ([fbc135b](https://github.com/dylfrancis/aurral-pocket/commit/fbc135b671ce72f61078d9828e4026de0b18b70d))
* **player:** sync the play queue with Aurral across devices ([#360](https://github.com/dylfrancis/aurral-pocket/issues/360)) ([#390](https://github.com/dylfrancis/aurral-pocket/issues/390)) ([6e5e756](https://github.com/dylfrancis/aurral-pocket/commit/6e5e756bde6a2dbb1028b46fbbc88bb6fc479379))
* **player:** transcode streams with the Aurral session ([#383](https://github.com/dylfrancis/aurral-pocket/issues/383)) ([e4bce60](https://github.com/dylfrancis/aurral-pocket/commit/e4bce6008e7a14c710621b5f0214d4a789e08b0b))
* **plugins:** run plugin actions from pocket's menus ([#369](https://github.com/dylfrancis/aurral-pocket/issues/369)) ([#399](https://github.com/dylfrancis/aurral-pocket/issues/399)) ([3199213](https://github.com/dylfrancis/aurral-pocket/commit/319921356aacc987e9b2c63d0e21d6eeb64c2944))
* **search:** find Library songs and your playlists ([#366](https://github.com/dylfrancis/aurral-pocket/issues/366)) ([#396](https://github.com/dylfrancis/aurral-pocket/issues/396)) ([0c6b2d1](https://github.com/dylfrancis/aurral-pocket/commit/0c6b2d1d314f37086e1d5f38c18ad64906dfbf40))
* **ui:** draw every artist image as a circle ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([bdb8972](https://github.com/dylfrancis/aurral-pocket/commit/bdb89725982982587b7e57faeec047c5a93bb5b9))
* **ui:** enlarge section headers and put the chevron after the title ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([db5aa8e](https://github.com/dylfrancis/aurral-pocket/commit/db5aa8e8c8567dde694c3807458a74387bff0230))
* **ui:** match the skeleton loaders to the new layouts ([#379](https://github.com/dylfrancis/aurral-pocket/issues/379)) ([f12c5ce](https://github.com/dylfrancis/aurral-pocket/commit/f12c5ceb5d609e6e0e3929338f2bc8002a1e5081))


### Bug Fixes

* **artist:** load artist details without the SSE stream ([#350](https://github.com/dylfrancis/aurral-pocket/issues/350)) ([#372](https://github.com/dylfrancis/aurral-pocket/issues/372)) ([2dca6ee](https://github.com/dylfrancis/aurral-pocket/commit/2dca6eefc2917d454d75262c77dc0bcdb41ee30b))
* **discover:** move editorial playlists to the Browse playlist routes ([#355](https://github.com/dylfrancis/aurral-pocket/issues/355)) ([#385](https://github.com/dylfrancis/aurral-pocket/issues/385)) ([cf265ab](https://github.com/dylfrancis/aurral-pocket/commit/cf265ab4ebd3c23cde3e6ed931263b4c43519ea7))
* **flow:** mark the playlists a song is already in ([#349](https://github.com/dylfrancis/aurral-pocket/issues/349)) ([#408](https://github.com/dylfrancis/aurral-pocket/issues/408)) ([1771aeb](https://github.com/dylfrancis/aurral-pocket/commit/1771aebc23c8a5f13c3c8c15c2a3bd52ba5d5260))
* **flow:** move playlists to the static-playlist routes and accessPlaylists ([#353](https://github.com/dylfrancis/aurral-pocket/issues/353)) ([#381](https://github.com/dylfrancis/aurral-pocket/issues/381)) ([177dcb3](https://github.com/dylfrancis/aurral-pocket/commit/177dcb31828a652b6f35afb609cb14942a6c9238))
* **library:** put album and artist actions on Library IDs ([#352](https://github.com/dylfrancis/aurral-pocket/issues/352)) ([#374](https://github.com/dylfrancis/aurral-pocket/issues/374)) ([f3ff4f8](https://github.com/dylfrancis/aurral-pocket/commit/f3ff4f8985bdc711102f01bbde1f5547dcc0fcca))
* **library:** read the Library from GET /library ([#351](https://github.com/dylfrancis/aurral-pocket/issues/351)) ([#373](https://github.com/dylfrancis/aurral-pocket/issues/373)) ([846fef5](https://github.com/dylfrancis/aurral-pocket/commit/846fef589921c096e080ba45655613ee15be1079))
* **player:** rewrite saved stream paths to the Library stream route ([#356](https://github.com/dylfrancis/aurral-pocket/issues/356)) ([#386](https://github.com/dylfrancis/aurral-pocket/issues/386)) ([b49b010](https://github.com/dylfrancis/aurral-pocket/commit/b49b010caec22042364b9cd4e6feebf34841421f))
* **player:** show the cover tint in light mode ([#348](https://github.com/dylfrancis/aurral-pocket/issues/348)) ([#402](https://github.com/dylfrancis/aurral-pocket/issues/402)) ([8d5c1af](https://github.com/dylfrancis/aurral-pocket/commit/8d5c1af392253646ad8227508e335097e47a2a80))
* **search:** read Library albums from the album lookup ([#354](https://github.com/dylfrancis/aurral-pocket/issues/354)) ([#384](https://github.com/dylfrancis/aurral-pocket/issues/384)) ([476d6dd](https://github.com/dylfrancis/aurral-pocket/commit/476d6dde712bbe5e634dab6ce356b5ed2103fda9))

## [0.15.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.14.0...v0.15.0) (2026-11-14)


### Features

* **activity:** filter by status and mark quality upgrades ([#285](https://github.com/dylfrancis/aurral-pocket/issues/285)) ([#334](https://github.com/dylfrancis/aurral-pocket/issues/334)) ([98b374b](https://github.com/dylfrancis/aurral-pocket/commit/98b374b76ed3a38ac278ec7805ff9e606e94fead))
* **auth:** send custom headers to the server for reverse proxies ([#330](https://github.com/dylfrancis/aurral-pocket/issues/330)) ([#333](https://github.com/dylfrancis/aurral-pocket/issues/333)) ([cc9f5d0](https://github.com/dylfrancis/aurral-pocket/commit/cc9f5d0b8f0a3c2791070b5ca5f5d1be7f867f30))
* **discover:** add the Trending charts page ([#283](https://github.com/dylfrancis/aurral-pocket/issues/283)) ([#319](https://github.com/dylfrancis/aurral-pocket/issues/319)) ([7c7a324](https://github.com/dylfrancis/aurral-pocket/commit/7c7a324da9162713b7aa04de4b19f705e4f8385f))
* **discover:** group recommendations by why they showed up ([#284](https://github.com/dylfrancis/aurral-pocket/issues/284)) ([#331](https://github.com/dylfrancis/aurral-pocket/issues/331)) ([4e4c33d](https://github.com/dylfrancis/aurral-pocket/commit/4e4c33da95a6f0d9f6a21562ffcb0e6792dc2ef1))
* **flow:** create flows from templates in the + menu ([#264](https://github.com/dylfrancis/aurral-pocket/issues/264)) ([#321](https://github.com/dylfrancis/aurral-pocket/issues/321)) ([d8bf623](https://github.com/dylfrancis/aurral-pocket/commit/d8bf6231fc95639785894a913d4cff7e286ddcb5))
* **flow:** preview flow picks before downloading them ([#282](https://github.com/dylfrancis/aurral-pocket/issues/282)) ([#332](https://github.com/dylfrancis/aurral-pocket/issues/332)) ([659eb71](https://github.com/dylfrancis/aurral-pocket/commit/659eb711637361fe52d1f3e0403f1983386be191))
* **flow:** stop and retry single track downloads ([#267](https://github.com/dylfrancis/aurral-pocket/issues/267)) ([#329](https://github.com/dylfrancis/aurral-pocket/issues/329)) ([7e981df](https://github.com/dylfrancis/aurral-pocket/commit/7e981df57d68f50bcf99b30ff9ca6b461185a3a5))
* **library:** route album actions to Aurral-managed albums ([#266](https://github.com/dylfrancis/aurral-pocket/issues/266)) ([#328](https://github.com/dylfrancis/aurral-pocket/issues/328)) ([1d9290c](https://github.com/dylfrancis/aurral-pocket/commit/1d9290cbe6149d0c21a7d5ee245102c4097f0906))
* **library:** show Aurral-managed album downloads in Activity and the library ([#265](https://github.com/dylfrancis/aurral-pocket/issues/265)) ([#327](https://github.com/dylfrancis/aurral-pocket/issues/327)) ([fccc7eb](https://github.com/dylfrancis/aurral-pocket/commit/fccc7eb8a5815651e044ca40d9078610b61cd5b9))
* **library:** tint the album page with its cover's color ([#339](https://github.com/dylfrancis/aurral-pocket/issues/339)) ([afafa0e](https://github.com/dylfrancis/aurral-pocket/commit/afafa0e8a8849154b7332a42aadf8388894f24c2))
* **offline:** save albums, playlists and songs for offline play ([#315](https://github.com/dylfrancis/aurral-pocket/issues/315)) ([#341](https://github.com/dylfrancis/aurral-pocket/issues/341)) ([0b57187](https://github.com/dylfrancis/aurral-pocket/commit/0b57187885f6dddc2f1a3a11a5a9150e1b28255c))
* **player:** rebuild now playing as a full-screen tinted sheet ([#317](https://github.com/dylfrancis/aurral-pocket/issues/317)) ([64bb557](https://github.com/dylfrancis/aurral-pocket/commit/64bb557386cc4da2990ab9f238e6fc6502e1a11e))
* **settings:** add a Playback and Storage page ([#336](https://github.com/dylfrancis/aurral-pocket/issues/336)) ([#342](https://github.com/dylfrancis/aurral-pocket/issues/342)) ([bbae6fa](https://github.com/dylfrancis/aurral-pocket/commit/bbae6fa64b86c2817a2057856c414ac1978eceba))
* **settings:** rebuild Settings as a screen and move it and Activity to overflow ([#316](https://github.com/dylfrancis/aurral-pocket/issues/316)) ([#337](https://github.com/dylfrancis/aurral-pocket/issues/337)) ([21b16e3](https://github.com/dylfrancis/aurral-pocket/commit/21b16e3ccb12cf939f39b3d44d20d91c3fe133e0))
* **shazam:** offer the song, its album and every credited artist ([#344](https://github.com/dylfrancis/aurral-pocket/issues/344)) ([#347](https://github.com/dylfrancis/aurral-pocket/issues/347)) ([8b4ac0d](https://github.com/dylfrancis/aurral-pocket/commit/8b4ac0d24746dc5c7f1913cba7bfc9244bdf152c))


### Bug Fixes

* **artist:** open Library and Activity artists on the shared artist page ([#325](https://github.com/dylfrancis/aurral-pocket/issues/325)) ([#345](https://github.com/dylfrancis/aurral-pocket/issues/345)) ([7ce92d8](https://github.com/dylfrancis/aurral-pocket/commit/7ce92d8c2ce1dd568bd7c18940bc20fcb8911442))
* **header:** blur rows under the header on pages with a scroll title ([#338](https://github.com/dylfrancis/aurral-pocket/issues/338)) ([#340](https://github.com/dylfrancis/aurral-pocket/issues/340)) ([be0a0da](https://github.com/dylfrancis/aurral-pocket/commit/be0a0da942f124ebe3fcc449c4ff0cf79f5f3288))
* **library:** read release years from the date text ([#346](https://github.com/dylfrancis/aurral-pocket/issues/346)) ([ef6d180](https://github.com/dylfrancis/aurral-pocket/commit/ef6d1808e397de5296d84b62bba1529b62ffc93f))
* **player:** keep unsent plays with the account that played them ([#313](https://github.com/dylfrancis/aurral-pocket/issues/313)) ([#335](https://github.com/dylfrancis/aurral-pocket/issues/335)) ([9dfc005](https://github.com/dylfrancis/aurral-pocket/commit/9dfc005e01d2231cd5da1b5fdb4ac06659a5b6fb))
* **player:** show the favorite button on flow and playlist tracks ([#320](https://github.com/dylfrancis/aurral-pocket/issues/320)) ([22b9e73](https://github.com/dylfrancis/aurral-pocket/commit/22b9e73a74dfc082c95af71fe85b5534803ac773))

## [0.14.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.13.0...v0.14.0) (2026-11-08)


### Features

* **artist:** add Compilations rows using the web's release filters ([#300](https://github.com/dylfrancis/aurral-pocket/issues/300)) ([#311](https://github.com/dylfrancis/aurral-pocket/issues/311)) ([c584cc1](https://github.com/dylfrancis/aurral-pocket/commit/c584cc1a7575bb4e6796a3560ce00bd8b9069e2d))
* **auth:** confirm the current password before changing it ([#268](https://github.com/dylfrancis/aurral-pocket/issues/268)) ([#312](https://github.com/dylfrancis/aurral-pocket/issues/312)) ([59f53e6](https://github.com/dylfrancis/aurral-pocket/commit/59f53e6da3efc4e0fe1deddac918a326b3c9926c))
* **discover:** replace Playlists for You with Deezer editorial playlist ([#308](https://github.com/dylfrancis/aurral-pocket/issues/308)) ([03e28c7](https://github.com/dylfrancis/aurral-pocket/commit/03e28c78535fc682b8d06fac78419cfd413946fd))
* **flow:** open flows and playlists on their own pages ([#304](https://github.com/dylfrancis/aurral-pocket/issues/304)) ([#306](https://github.com/dylfrancis/aurral-pocket/issues/306)) ([e256c20](https://github.com/dylfrancis/aurral-pocket/commit/e256c20b89320d262468617b2473b04c49fdb278))
* **library:** add a favorites screen ([#240](https://github.com/dylfrancis/aurral-pocket/issues/240)) ([#302](https://github.com/dylfrancis/aurral-pocket/issues/302)) ([7d2be42](https://github.com/dylfrancis/aurral-pocket/commit/7d2be4298e1092e73817a8b009f9c2c2f61460ca))
* **library:** add a genres list and genre detail screen ([#239](https://github.com/dylfrancis/aurral-pocket/issues/239)) ([#299](https://github.com/dylfrancis/aurral-pocket/issues/299)) ([aa794a5](https://github.com/dylfrancis/aurral-pocket/commit/aa794a523548fa4ae55cea63d54b577eb5f2c5cd))
* **library:** add a whole-library albums screen ([#238](https://github.com/dylfrancis/aurral-pocket/issues/238)) ([#296](https://github.com/dylfrancis/aurral-pocket/issues/296)) ([5cde7cc](https://github.com/dylfrancis/aurral-pocket/commit/5cde7ccd0a2eafbbc2dec843790cddcc050126ee))
* **library:** load album and artist covers from Aurral's artwork path ([#269](https://github.com/dylfrancis/aurral-pocket/issues/269)) ([#297](https://github.com/dylfrancis/aurral-pocket/issues/297)) ([56ac3bf](https://github.com/dylfrancis/aurral-pocket/commit/56ac3bff599b0b4e5fec9b80eb36dc07bf606d38))
* **library:** move static playlists from the Flows tab to Library ([#304](https://github.com/dylfrancis/aurral-pocket/issues/304)) ([#305](https://github.com/dylfrancis/aurral-pocket/issues/305)) ([f05c712](https://github.com/dylfrancis/aurral-pocket/commit/f05c712d6c7211458ab9336aa5cee9eab00dcf96))
* **player:** count a play at half the track or four minutes ([#286](https://github.com/dylfrancis/aurral-pocket/issues/286)) ([#314](https://github.com/dylfrancis/aurral-pocket/issues/314)) ([375db3d](https://github.com/dylfrancis/aurral-pocket/commit/375db3d4ca67c955d0d2e97b36e57dbea16dacc3))
* **ui:** restyle tag chips as neutral round pills ([3c2ccb8](https://github.com/dylfrancis/aurral-pocket/commit/3c2ccb89707d0d1a0616fc1600f81a3aab15160e))


### Bug Fixes

* **artist:** hold the library action until the lookup answers ([858c04c](https://github.com/dylfrancis/aurral-pocket/commit/858c04c219135224b468480746675d0b3725781d))
* **deps:** bump react-native-nitro-player to 1.8.1 ([#292](https://github.com/dylfrancis/aurral-pocket/issues/292)) ([3f2ff73](https://github.com/dylfrancis/aurral-pocket/commit/3f2ff73129cffedccda0a45c8772eb793611870f))
* **discover:** keep the News entry and row styles when saving the layout ([#281](https://github.com/dylfrancis/aurral-pocket/issues/281)) ([#295](https://github.com/dylfrancis/aurral-pocket/issues/295)) ([befb543](https://github.com/dylfrancis/aurral-pocket/commit/befb543a85a1513df77764617b53ae28264c440d))
* **flow:** add new releases, recent listening and excluded tags to the flow editor ([#280](https://github.com/dylfrancis/aurral-pocket/issues/280)) ([#294](https://github.com/dylfrancis/aurral-pocket/issues/294)) ([405b216](https://github.com/dylfrancis/aurral-pocket/commit/405b216aca64d29f2d199550576ce3da89545a6f))
* **player:** delete engine playlists left by earlier sessions ([#288](https://github.com/dylfrancis/aurral-pocket/issues/288)) ([#291](https://github.com/dylfrancis/aurral-pocket/issues/291)) ([8a3552b](https://github.com/dylfrancis/aurral-pocket/commit/8a3552b84792774f8b9f4d8f25e6f8131c15ca7f))
* **player:** load the queue from the started track ([#301](https://github.com/dylfrancis/aurral-pocket/issues/301)) ([#310](https://github.com/dylfrancis/aurral-pocket/issues/310)) ([b7dad47](https://github.com/dylfrancis/aurral-pocket/commit/b7dad47a326915a66b7076a502994ea0346dd888))

## [0.13.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.12.0...v0.13.0) (2026-11-05)


### Features

* **library:** add favorites, genres, and single-album reads for 2.7.0 ([#241](https://github.com/dylfrancis/aurral-pocket/issues/241)) ([2dfa1bc](https://github.com/dylfrancis/aurral-pocket/commit/2dfa1bcaf54e04d4f35af386235a8e1dac4ef1d3)), closes [#235](https://github.com/dylfrancis/aurral-pocket/issues/235)
* **library:** make the library home a category list ([#244](https://github.com/dylfrancis/aurral-pocket/issues/244)) ([e3b45b9](https://github.com/dylfrancis/aurral-pocket/commit/e3b45b95f537f2e2122076dbeae32d2f6493da7d)), closes [#237](https://github.com/dylfrancis/aurral-pocket/issues/237)
* **library:** show album detail as a route page ([#242](https://github.com/dylfrancis/aurral-pocket/issues/242)) ([c95ee87](https://github.com/dylfrancis/aurral-pocket/commit/c95ee879e3591586fc4a57128d0f268b7eee84f0))
* **player:** add play-next and add-to-queue queue edits ([#232](https://github.com/dylfrancis/aurral-pocket/issues/232)) ([f000e98](https://github.com/dylfrancis/aurral-pocket/commit/f000e98dc5b24aea79f6bd02dad59e15ed9b2d33))


### Bug Fixes

* **android:** strip the unused data sync foreground permission ([78d8cee](https://github.com/dylfrancis/aurral-pocket/commit/78d8ceecb858d3082b539535f1f5978ac95fb30a))
* **discover:** read multi-artist nearby shows ([#257](https://github.com/dylfrancis/aurral-pocket/issues/257)) ([#273](https://github.com/dylfrancis/aurral-pocket/issues/273)) ([555abc2](https://github.com/dylfrancis/aurral-pocket/commit/555abc2477e11ef498bd000b5d876f4ba6ec275e))
* **flow:** drop the flow retry action and surface flow errors ([#260](https://github.com/dylfrancis/aurral-pocket/issues/260)) ([#274](https://github.com/dylfrancis/aurral-pocket/issues/274)) ([bc9c3c6](https://github.com/dylfrancis/aurral-pocket/commit/bc9c3c627567654e737ebbfa838708cd21fd2d17))
* **library:** request wanted albums explicitly from the canonical library ([#271](https://github.com/dylfrancis/aurral-pocket/issues/271)) ([1304c92](https://github.com/dylfrancis/aurral-pocket/commit/1304c92e7f31ce06e3dff777528b68677a9c9a63)), closes [#258](https://github.com/dylfrancis/aurral-pocket/issues/258)
* **library:** send Lidarr album ids to Lidarr album actions ([#259](https://github.com/dylfrancis/aurral-pocket/issues/259)) ([#270](https://github.com/dylfrancis/aurral-pocket/issues/270)) ([1a8aaff](https://github.com/dylfrancis/aurral-pocket/commit/1a8aaffb1b837336c03552cd9f1de5c6d743ec44))
* **settings:** save listening history per provider through its own route ([#279](https://github.com/dylfrancis/aurral-pocket/issues/279)) ([#290](https://github.com/dylfrancis/aurral-pocket/issues/290)) ([d499773](https://github.com/dylfrancis/aurral-pocket/commit/d49977335779873f56de43c97900ea8c109d6fbc))

## [0.12.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.11.1...v0.12.0) (2026-08-28)


### Features

* adopt Aurral 2.6.1 and page the artist list through the canonical route ([#213](https://github.com/dylfrancis/aurral-pocket/issues/213)) ([aa78fd2](https://github.com/dylfrancis/aurral-pocket/commit/aa78fd2cb9b03be58583a04af89e8a798ef39b0b))
* **auth:** add OIDC sign-in ([#206](https://github.com/dylfrancis/aurral-pocket/issues/206)) ([#211](https://github.com/dylfrancis/aurral-pocket/issues/211)) ([6cba1d4](https://github.com/dylfrancis/aurral-pocket/commit/6cba1d47f815a9a3480e9508ee1e54b988824c0c))
* **flow:** add a release-year range to the flow editor ([#210](https://github.com/dylfrancis/aurral-pocket/issues/210)) ([7d2f2c0](https://github.com/dylfrancis/aurral-pocket/commit/7d2f2c0cb0a392190c2a920a5c83c04cc1cd2bc1)), closes [#207](https://github.com/dylfrancis/aurral-pocket/issues/207)
* **flow:** add the recordHistory control to flow editing ([#208](https://github.com/dylfrancis/aurral-pocket/issues/208)) ([b0f21b7](https://github.com/dylfrancis/aurral-pocket/commit/b0f21b76ca69bc2db40788b331948a5bb3f85d46)), closes [#198](https://github.com/dylfrancis/aurral-pocket/issues/198)
* **library:** adopt the canonical library read path ([#199](https://github.com/dylfrancis/aurral-pocket/issues/199)) ([1fe5221](https://github.com/dylfrancis/aurral-pocket/commit/1fe5221404b5d6cdee7a4cce9c5190b8b6683d6b))
* **library:** serve the screens from the paged canonical route ([#220](https://github.com/dylfrancis/aurral-pocket/issues/220)) ([486c140](https://github.com/dylfrancis/aurral-pocket/commit/486c140e3a724f9f639bc5b6706478983e059474)), closes [#214](https://github.com/dylfrancis/aurral-pocket/issues/214)
* **player:** add the mini player and the now-playing screen ([#223](https://github.com/dylfrancis/aurral-pocket/issues/223)) ([65f8cdb](https://github.com/dylfrancis/aurral-pocket/commit/65f8cdb6f75c9b7197b9f82607cc876eb51760a7))
* **player:** persist the playback queue across restarts ([#224](https://github.com/dylfrancis/aurral-pocket/issues/224)) ([ec44566](https://github.com/dylfrancis/aurral-pocket/commit/ec445669fb9508cbccb60146fd9f26ca36e35753))
* **player:** play owned tracks through the Nitro engine ([#221](https://github.com/dylfrancis/aurral-pocket/issues/221)) ([e70f155](https://github.com/dylfrancis/aurral-pocket/commit/e70f155e165736c8ff9b8f57e7187a521270cd1a))
* **player:** queue the album and add transport controls ([#222](https://github.com/dylfrancis/aurral-pocket/issues/222)) ([dd5334c](https://github.com/dylfrancis/aurral-pocket/commit/dd5334c3503d153822fa85eadeaca147cef47a2a))
* **player:** report plays to Aurral and offer local history ([#225](https://github.com/dylfrancis/aurral-pocket/issues/225)) ([0ad19db](https://github.com/dylfrancis/aurral-pocket/commit/0ad19dbe0aef258a1ec7a3030429ff666ef4d8b7))
* **settings:** honor the server date and time format ([#226](https://github.com/dylfrancis/aurral-pocket/issues/226)) ([df037f2](https://github.com/dylfrancis/aurral-pocket/commit/df037f27e84ffb1fde41affa9530c846d5c39abb))


### Bug Fixes

* **library:** fall back to Lidarr statistics when Aurral cannot see the files ([5c68c36](https://github.com/dylfrancis/aurral-pocket/commit/5c68c3678a509e50deac44d33035fda69cd9a3ce))
* **library:** keep the screens on the legacy read path ([be3d497](https://github.com/dylfrancis/aurral-pocket/commit/be3d497a473dca3bdb3ffe94812660d549caf9f0))

## [0.11.1](https://github.com/dylfrancis/aurral-pocket/compare/v0.11.0...v0.11.1) (2026-08-18)


### Bug Fixes

* **discover:** stop editorial playlists from crashing the detail sheet ([#196](https://github.com/dylfrancis/aurral-pocket/issues/196)) ([c7bfc93](https://github.com/dylfrancis/aurral-pocket/commit/c7bfc93a9de2d998fb7bf6d51b9fafc2d58c8986)), closes [#195](https://github.com/dylfrancis/aurral-pocket/issues/195)

## [0.11.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.10.2...v0.11.0) (2026-08-13)


### Features

* **library:** add alphabet index scroller to the library screen ([#185](https://github.com/dylfrancis/aurral-pocket/issues/185)) ([6fac04c](https://github.com/dylfrancis/aurral-pocket/commit/6fac04c26bce6ac855364c2d034444593198a3e9)), closes [#63](https://github.com/dylfrancis/aurral-pocket/issues/63)
* **playlists:** add tracks to static playlists from flows and artist pages ([#187](https://github.com/dylfrancis/aurral-pocket/issues/187)) ([22977ee](https://github.com/dylfrancis/aurral-pocket/commit/22977eea9e9c066ca73b2a657d84c05c688fee54))
* **ui:** add list and grid view options to collection screens ([#191](https://github.com/dylfrancis/aurral-pocket/issues/191)) ([cc1850e](https://github.com/dylfrancis/aurral-pocket/commit/cc1850ec9050e08d3efa37084cf7bce18c65efc0))
* **ui:** use the platform system font to match web branding ([#190](https://github.com/dylfrancis/aurral-pocket/issues/190)) ([81fea93](https://github.com/dylfrancis/aurral-pocket/commit/81fea9364c47cbf36c75dbc55a2e8f0a753f3dbd))


### Bug Fixes

* **search:** keep the Android header search icon from disappearing ([#192](https://github.com/dylfrancis/aurral-pocket/issues/192)) ([5454591](https://github.com/dylfrancis/aurral-pocket/commit/5454591cce3588f5e877b6523883af414ad18791))

## [0.10.2](https://github.com/dylfrancis/aurral-pocket/compare/v0.10.1...v0.10.2) (2026-08-11)


### Bug Fixes

* **flow:** fetch playlist tracks from the jobs endpoint ([#180](https://github.com/dylfrancis/aurral-pocket/issues/180)) ([3ff12b5](https://github.com/dylfrancis/aurral-pocket/commit/3ff12b5e3030ad04aa7cbeef1753e5ddece909c6)), closes [#176](https://github.com/dylfrancis/aurral-pocket/issues/176)
* rename the Flow tab to Playlists ([#183](https://github.com/dylfrancis/aurral-pocket/issues/183)) ([01d2db0](https://github.com/dylfrancis/aurral-pocket/commit/01d2db08859d382e3378de0d20043ebda36897cb)), closes [#178](https://github.com/dylfrancis/aurral-pocket/issues/178)
* show artist cover art in search results ([#182](https://github.com/dylfrancis/aurral-pocket/issues/182)) ([074f5f0](https://github.com/dylfrancis/aurral-pocket/commit/074f5f0d21ec36d54d0c87171c0fd9869896fa54)), closes [#177](https://github.com/dylfrancis/aurral-pocket/issues/177)

## [0.10.1](https://github.com/dylfrancis/aurral-pocket/compare/v0.10.0...v0.10.1) (2026-08-10)


### Bug Fixes

* use black text and icons on brand green surfaces ([f6fbe54](https://github.com/dylfrancis/aurral-pocket/commit/f6fbe54f5bec0e508f8dcf1c19d9258ee8ec15af))
* use native search bar on blocklist and block artists from artist page ([8195c33](https://github.com/dylfrancis/aurral-pocket/commit/8195c33fb782430a11c0eb9cea6e009b24f9bd0a))

## [0.10.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.9.0...v0.10.0) (2026-08-10)


### Features

* **activity:** sync activity page with aurral 2.0 ([#173](https://github.com/dylfrancis/aurral-pocket/issues/173)) ([9d80196](https://github.com/dylfrancis/aurral-pocket/commit/9d80196382389efcf89955997490454f213cbaa9))
* **discover:** sync API contract with aurral test backend ([#148](https://github.com/dylfrancis/aurral-pocket/issues/148)) ([58441ad](https://github.com/dylfrancis/aurral-pocket/commit/58441ad047153d16b4965ebc17d6738c34511613))
* **ui:** ui refresh and update to match aurral 2.0 ([#146](https://github.com/dylfrancis/aurral-pocket/issues/146)) ([0689487](https://github.com/dylfrancis/aurral-pocket/commit/06894877279f4aae324999c83ae063291daaab7b))


### Bug Fixes

* **app:** gate flow fetch on permission and contain route failures ([#168](https://github.com/dylfrancis/aurral-pocket/issues/168)) ([e857d65](https://github.com/dylfrancis/aurral-pocket/commit/e857d651f416852fcd8e013a126766aae252e49f)), closes [#160](https://github.com/dylfrancis/aurral-pocket/issues/160)
* **discover:** contain Playlists for You card artwork ([#154](https://github.com/dylfrancis/aurral-pocket/issues/154)) ([3fbc1f7](https://github.com/dylfrancis/aurral-pocket/commit/3fbc1f7e2153e2bd460cdd485ad2a766bdab57b6)), closes [#153](https://github.com/dylfrancis/aurral-pocket/issues/153)
* **flow:** target aurral 2.0 /playlists mount directly ([#166](https://github.com/dylfrancis/aurral-pocket/issues/166)) ([8dee6a3](https://github.com/dylfrancis/aurral-pocket/commit/8dee6a30a2e1650be1bf50b2990e76d6fbfb1309)), closes [#160](https://github.com/dylfrancis/aurral-pocket/issues/160)
* **ios:** sanitize prerelease version for CFBundleShortVersionString ([#149](https://github.com/dylfrancis/aurral-pocket/issues/149)) ([85e1e41](https://github.com/dylfrancis/aurral-pocket/commit/85e1e41a9a82f7845fd17919cebb062af6280e4d))
* **search:** migrate artist search to /search/unified ([#170](https://github.com/dylfrancis/aurral-pocket/issues/170)) ([4b04a9b](https://github.com/dylfrancis/aurral-pocket/commit/4b04a9b70096167be3ff6456c94e5478772412e0)), closes [#167](https://github.com/dylfrancis/aurral-pocket/issues/167)

## [0.10.0-test.1](https://github.com/dylfrancis/aurral-pocket/compare/v0.10.0-test...v0.10.0-test.1) (2026-06-19)


### Bug Fixes

* **ios:** sanitize prerelease version for CFBundleShortVersionString ([#149](https://github.com/dylfrancis/aurral-pocket/issues/149)) ([85e1e41](https://github.com/dylfrancis/aurral-pocket/commit/85e1e41a9a82f7845fd17919cebb062af6280e4d))

## [0.10.0-test](https://github.com/dylfrancis/aurral-pocket/compare/v0.9.0...v0.10.0-test) (2026-06-19)


### Features

* **discover:** sync API contract with aurral test backend ([#148](https://github.com/dylfrancis/aurral-pocket/issues/148)) ([58441ad](https://github.com/dylfrancis/aurral-pocket/commit/58441ad047153d16b4965ebc17d6738c34511613))
* **ui:** ui refresh and update to match aurral 2.0 ([#146](https://github.com/dylfrancis/aurral-pocket/issues/146)) ([0689487](https://github.com/dylfrancis/aurral-pocket/commit/06894877279f4aae324999c83ae063291daaab7b))

## [0.9.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.8.2...v0.9.0) (2026-06-11)


### Features

* **preview-track:** add new preview url from backend with direct call fallback ([b04b923](https://github.com/dylfrancis/aurral-pocket/commit/b04b9232b2da18242101492dc94e629e05658f4e))
* **settings:** add option to choose between light, dark, and system theme ([352671f](https://github.com/dylfrancis/aurral-pocket/commit/352671f1e2d00267da3c5731cdab1845c88c31b7))


### Bug Fixes

* **artist:** filter unmonitored tracked albums out of library ([deb4761](https://github.com/dylfrancis/aurral-pocket/commit/deb4761efcf6906ea2b12111726f6a00d6f0f87b))
* **artist:** optimistically update recently added artists with new artist ([#134](https://github.com/dylfrancis/aurral-pocket/issues/134)) ([bf9ef6c](https://github.com/dylfrancis/aurral-pocket/commit/bf9ef6c6bbc2e1e5786f0f23422afb6a46ad3c4d))
* **flow:** align flow editing with the aurral API contract ([#141](https://github.com/dylfrancis/aurral-pocket/issues/141)) ([881db04](https://github.com/dylfrancis/aurral-pocket/commit/881db04ae53f3bced150a618ef0c172042102e71)), closes [#139](https://github.com/dylfrancis/aurral-pocket/issues/139)
* **flow:** edit a one-time snapshot so the status poll cannot clobber drafts ([#142](https://github.com/dylfrancis/aurral-pocket/issues/142)) ([86fef32](https://github.com/dylfrancis/aurral-pocket/commit/86fef32c6cd0ffda072f37ce03f8aad25711d506)), closes [#138](https://github.com/dylfrancis/aurral-pocket/issues/138)
* **flow:** refetch status immediately when tab regains focus ([#140](https://github.com/dylfrancis/aurral-pocket/issues/140)) ([fbdecfe](https://github.com/dylfrancis/aurral-pocket/commit/fbdecfe58b2d2e2ffb41355148e3c0b549035ba2)), closes [#131](https://github.com/dylfrancis/aurral-pocket/issues/131)

## [0.8.2](https://github.com/dylfrancis/aurral-pocket/compare/v0.8.1...v0.8.2) (2026-06-01)


### Bug Fixes

* **android:** allow http traffic on non-local networks ([0246651](https://github.com/dylfrancis/aurral-pocket/commit/02466516bc8a3de2c13b23b1d35a7cfae7fa7ec2))

## [0.8.1](https://github.com/dylfrancis/aurral-pocket/compare/v0.8.0...v0.8.1) (2026-05-28)


### Bug Fixes

* **auth:** fix 401 bad path and handling of non-json responses ([70f6911](https://github.com/dylfrancis/aurral-pocket/commit/70f6911464e65ac3df20d2e62b487e469415621e))
* **ios:** allow self-hosted servers with non-ATS-compliant TLS configurations ([519643d](https://github.com/dylfrancis/aurral-pocket/commit/519643d44f86e17b9ae948e56067749d66a86683))

## [0.8.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.7.0...v0.8.0) (2026-05-27)


### Features

* **artist:** add refresh all missing album mechanic ([ef28e0a](https://github.com/dylfrancis/aurral-pocket/commit/ef28e0a227731d2b225293d69c083ae7e06c5ef9))
* **artist:** add refresh all missing albums ([81de7e0](https://github.com/dylfrancis/aurral-pocket/commit/81de7e0fd73dc35d6f91a982431320fe9aff476d))
* **artist:** move action buttons to toolbar ([0419940](https://github.com/dylfrancis/aurral-pocket/commit/041994096caa27e6855c21e053abaca000a6a7b2))
* **shazam:** add shazam integration ([#122](https://github.com/dylfrancis/aurral-pocket/issues/122)) ([1c00e7d](https://github.com/dylfrancis/aurral-pocket/commit/1c00e7dc58b747a5df0ee6ff20b92b1376d66c8d))


### Bug Fixes

* **discover:** correct close button on customize discover sheet ([3b38c4b](https://github.com/dylfrancis/aurral-pocket/commit/3b38c4b94834c03d49e772b1a85fdf171c812269))
* **ios:** add proper navbar background on ios 18 or below ([fa2361b](https://github.com/dylfrancis/aurral-pocket/commit/fa2361b2f927b3ab4892986ac45a77d6d501d6b1))
* **ios:** ios 18 proper background material rendering fix ([c6c2d8c](https://github.com/dylfrancis/aurral-pocket/commit/c6c2d8c12954485cc16675c70452635224b2b38e))

## [0.7.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.6.0...v0.7.0) (2026-05-24)


### Features

* **blocklist:** add blocklist ([#108](https://github.com/dylfrancis/aurral-pocket/issues/108)) ([2b7f33a](https://github.com/dylfrancis/aurral-pocket/commit/2b7f33a7d6c1681f624bb9ac50395c66bbb2c7a3))
* **discover:** add customizable discover page sections ([#111](https://github.com/dylfrancis/aurral-pocket/issues/111)) ([1526383](https://github.com/dylfrancis/aurral-pocket/commit/1526383f32f57d5978fb2403d2a73dfd166c02bb))
* **settings:** add x button ([466a150](https://github.com/dylfrancis/aurral-pocket/commit/466a15073939d4aec770553efee1a6c499cae712))
* **settings:** flesh out settings page ([#106](https://github.com/dylfrancis/aurral-pocket/issues/106)) ([558c032](https://github.com/dylfrancis/aurral-pocket/commit/558c032c48072baa24950cfa14744d5c03180b9e))
* **shows-near-you:** add full shows near you page ([#110](https://github.com/dylfrancis/aurral-pocket/issues/110)) ([172a44a](https://github.com/dylfrancis/aurral-pocket/commit/172a44acbf329bbbbe90ff9c78973a90d4ba13f6))


### Bug Fixes

* **artist:** android image hero style reduction ([3cb34bd](https://github.com/dylfrancis/aurral-pocket/commit/3cb34bda3036394157c5c148793243a913a664b6))
* **artist:** restore deezer preview on release groups ([802ea2c](https://github.com/dylfrancis/aurral-pocket/commit/802ea2c14d05d1799516e7ba4ac9ea4031640bb1))

## [0.6.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.5.0...v0.6.0) (2026-05-11)


### Features

* **artist:** add album search in view all albums view ([#97](https://github.com/dylfrancis/aurral-pocket/issues/97)) ([d8e3870](https://github.com/dylfrancis/aurral-pocket/commit/d8e38705e9b25859cbd8d6283e3cb0450212f814))
* **search:** add album search ([#92](https://github.com/dylfrancis/aurral-pocket/issues/92)) ([c83b8b2](https://github.com/dylfrancis/aurral-pocket/commit/c83b8b2ea201fda5378c148316a43cb90e4b808e))


### Bug Fixes

* **artist:** album art loading refresh and styling updates ([94c17df](https://github.com/dylfrancis/aurral-pocket/commit/94c17dfd8945023ecf4db49536823b76a1e2deed))

## [0.5.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.4.0...v0.5.0) (2026-05-05)


### Features

* **flow:** add flow page ([#84](https://github.com/dylfrancis/aurral-pocket/issues/84)) ([51c5f9b](https://github.com/dylfrancis/aurral-pocket/commit/51c5f9b44db903c894cd7ade7962b614078259fd))

## [0.4.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.3.1...v0.4.0) (2026-04-25)


### Features

* **discover:** discover page improvements ([#74](https://github.com/dylfrancis/aurral-pocket/issues/74)) ([73627cb](https://github.com/dylfrancis/aurral-pocket/commit/73627cbd4d3e6826dcbf443123702c83bfef02f9))
* **requests:** add requests page ([#70](https://github.com/dylfrancis/aurral-pocket/issues/70)) ([a59fa9a](https://github.com/dylfrancis/aurral-pocket/commit/a59fa9ae3c30423e6de4f703653442ee60b1fc71))


### Bug Fixes

* **tag:** fix tag click showing proper screen and results ([#75](https://github.com/dylfrancis/aurral-pocket/issues/75)) ([e2c4863](https://github.com/dylfrancis/aurral-pocket/commit/e2c486349bd568315611f81a41518fa4c14559e4))

## [0.3.1](https://github.com/dylfrancis/aurral-pocket/compare/v0.3.0...v0.3.1) (2026-04-21)


### Bug Fixes

* **artist:** add recycle key on image to load in placeholder on fast scroll ([#69](https://github.com/dylfrancis/aurral-pocket/issues/69)) ([3bf0e8a](https://github.com/dylfrancis/aurral-pocket/commit/3bf0e8afd3be11139b822ea840b02ac5c6ab37c0))
* **auth:** restore Face ID on session re-auth and fix credential persistence ([#60](https://github.com/dylfrancis/aurral-pocket/issues/60)) ([14fccf9](https://github.com/dylfrancis/aurral-pocket/commit/14fccf972b1de2d9236f8c8eedb027eb8ad39399))
* **search:** add try search all if recommended results are empty ([#66](https://github.com/dylfrancis/aurral-pocket/issues/66)) ([b46dd29](https://github.com/dylfrancis/aurral-pocket/commit/b46dd293e74a83d8c9f43246b364dcfa04ceba25))
* **search:** hide subtext if tag result is less than 1 ([#65](https://github.com/dylfrancis/aurral-pocket/issues/65)) ([182a883](https://github.com/dylfrancis/aurral-pocket/commit/182a88393e38125b52ae341df1fc941a328aa299))

## [0.3.0](https://github.com/dylfrancis/aurral-pocket/compare/v0.2.0...v0.3.0) (2026-04-20)

### Features

- **artist:** add skeleton loading for improved ui ([#44](https://github.com/dylfrancis/aurral-pocket/issues/44)) ([d2771a3](https://github.com/dylfrancis/aurral-pocket/commit/d2771a35106e80b53585f2e366163d9c8f0da2bc))
- **discover:** discover page ([#50](https://github.com/dylfrancis/aurral-pocket/issues/50)) ([bd9771c](https://github.com/dylfrancis/aurral-pocket/commit/bd9771c6f4f9a88555f937654a0973ef12163063))

### Bug Fixes

- **auth:** session expired popup on timeout of any request ([#40](https://github.com/dylfrancis/aurral-pocket/issues/40)) ([e7bf988](https://github.com/dylfrancis/aurral-pocket/commit/e7bf9888746b3adcbf39f70ce3de0ee72cf370a3))

## [0.2.0](https://github.com/dylfrancis/aurral-pocket/compare/aurral-pocket-v0.1.0...aurral-pocket-v0.2.0) (2026-04-13)

### Features

- **search:** search page ([#12](https://github.com/dylfrancis/aurral-pocket/issues/12)) ([e9b56bf](https://github.com/dylfrancis/aurral-pocket/commit/e9b56bf62b05f82b7216bef4761eaf8e82dd76ae))

## [0.1.0](https://github.com/dylfrancis/aurral-pocket/compare/aurral-pocket-v0.0.1...aurral-pocket-v0.1.0) (2026-04-13)

### Features

- Auto login and redirect ([#6](https://github.com/dylfrancis/aurral-pocket/issues/6)) ([6f62b49](https://github.com/dylfrancis/aurral-pocket/commit/6f62b49780573c01ef142426061cfe57787f20af))
- continue library page ([#7](https://github.com/dylfrancis/aurral-pocket/issues/7)) ([d022ac8](https://github.com/dylfrancis/aurral-pocket/commit/d022ac8a1234f401b662f666bae81ffa6b598aeb))
- finish out albums & releases section for artist page ([#8](https://github.com/dylfrancis/aurral-pocket/issues/8)) ([56be98c](https://github.com/dylfrancis/aurral-pocket/commit/56be98ceee7277dfd5329bbd4eff0875286e7525))

### Bug Fixes

- regenerate lock file ([a14040a](https://github.com/dylfrancis/aurral-pocket/commit/a14040a8bb7176cfff6904d083c695cbc4c31eab))

### Miscellaneous Chores

- release 0.0.1 ([1009ed2](https://github.com/dylfrancis/aurral-pocket/commit/1009ed20d10ee078e570bf9680f41bcd1c4a7d45))
- release 0.1.0 ([a57e929](https://github.com/dylfrancis/aurral-pocket/commit/a57e929313b67a0f3046134412e49fdbb0b49a25))
