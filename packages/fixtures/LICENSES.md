# Licences des fichiers tiers de `packages/fixtures`

Toutes les données de ce paquet sont fictives. Les textes, PDF, bons de livraison et données
générées sont écrits pour le projet. Ce fichier liste ce qui vient d'ailleurs.

## Photos (`photos/`)

Photos libres de droits de la banque [Pexels](https://www.pexels.com), sous la
[licence Pexels](https://www.pexels.com/license/) : usage gratuit, modification permise, crédit
non obligatoire. La licence interdit notamment de revendre les photos telles quelles et de les
redistribuer dans une autre banque d'images. Le projet les utilise seulement comme exemples pour
les fonctionnalités 3.1 (pannes en photo) et 3.6 (inspection de chambre).

Les photos ont été réduites à 1 800 px au plus et réencodées sans leurs métadonnées (EXIF,
position GPS). Le nom du photographe est indiqué quand il était connu au moment du téléchargement.

| Fichier | Photographe | Source |
|---|---|---|
| `photos/breakdowns/leaking-pipe.jpg` | Swastik Arora | [Pexels 15206136](https://www.pexels.com/photo/15206136/) |
| `photos/breakdowns/broken-bulb.jpg` | non indiqué | [Pexels 128665](https://www.pexels.com/photo/128665/) |
| `photos/breakdowns/peeling-paint.jpg` | non indiqué | [Pexels 18841688](https://www.pexels.com/photo/18841688/) |
| `photos/breakdowns/broken-chair.jpg` | Ashlyn Miller | [Pexels 13251157](https://www.pexels.com/photo/13251157/) |
| `photos/rooms/room-01.jpg` | Uyohoini Solomon | [Pexels 19988067](https://www.pexels.com/photo/19988067/) |
| `photos/rooms/room-02.jpg` | Max Vakhtbovych | [Pexels 6186819](https://www.pexels.com/photo/6186819/) |
| `photos/rooms/room-03.jpg` | non indiqué | [Pexels 14580368](https://www.pexels.com/photo/14580368/) |
| `photos/rooms/room-04.jpg` | non indiqué | [Pexels 9320534](https://www.pexels.com/photo/9320534/) |
| `photos/rooms/room-05.jpg` | Edgard Motta | [Pexels 5628406](https://www.pexels.com/photo/5628406/) |
| `photos/rooms/room-06.jpg` | non indiqué | [Pexels 20390778](https://www.pexels.com/photo/20390778/) |

## Enregistrements vocaux (`audio/`)

Les fichiers `audio/VR*.m4a` sont produits par `pnpm fixtures:audio` avec la synthèse vocale de
macOS (`say`, voix système). La licence de macOS autorise l'usage des voix système pour créer
du contenu original dans un cadre personnel et non commercial, ce qui est le cas de ce projet
vitrine. Les textes lus sont les transcriptions fictives de `src/data/voice-reports.ts`.

## Police des bons de livraison

Les bons de livraison sont rendus avec la police DejaVu Sans du paquet npm `dejavu-fonts-ttf`
(licence Bitstream Vera ; les modifications DejaVu sont dans le domaine public). La police n'est
pas copiée dans le dépôt : elle est lue depuis `node_modules` au moment de la génération.
