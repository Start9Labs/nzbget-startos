import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '26.3:2',
  releaseNotes: {
    en_US:
      'NZBGet can now use StartOS shared volumes. Every volume you give it access to appears inside NZBGet under /mnt/volumes, by name, and Set Download Location can make one the place downloads are saved. If you rename a volume in StartOS, the paths NZBGet recorded follow it. Set Download Location can also keep unfinished downloads in NZBGet’s own storage, so an external drive receives each finished file in one pass. Requires StartOS 0.4.3 or later.',
    es_ES:
      'NZBGet ahora puede usar los volúmenes compartidos de StartOS. Cada volumen al que le dé acceso aparece dentro de NZBGet en /mnt/volumes, con su nombre, y Establecer ubicación de descargas puede convertir uno en el lugar donde se guardan las descargas. Si cambia el nombre de un volumen en StartOS, las rutas que NZBGet registró lo siguen. Establecer ubicación de descargas también puede mantener las descargas sin terminar en el almacenamiento propio de NZBGet, de modo que una unidad externa recibe cada archivo terminado de una sola pasada. Requiere StartOS 0.4.3 o posterior.',
    de_DE:
      'NZBGet kann jetzt geteilte StartOS-Volumes nutzen. Jedes Volume, auf das Sie ihm Zugriff geben, erscheint in NZBGet unter /mnt/volumes mit seinem Namen, und Downloadort festlegen kann eines zum Speicherort für Downloads machen. Wenn Sie ein Volume in StartOS umbenennen, folgen ihm die von NZBGet gespeicherten Pfade. Downloadort festlegen kann außerdem unfertige Downloads im eigenen Speicher von NZBGet behalten, sodass ein externes Laufwerk jede fertige Datei in einem Durchgang erhält. Erfordert StartOS 0.4.3 oder neuer.',
    pl_PL:
      'NZBGet może teraz korzystać z woluminów współdzielonych StartOS. Każdy wolumin, do którego przyznasz mu dostęp, pojawia się w NZBGet w /mnt/volumes pod swoją nazwą, a akcja Ustaw miejsce pobierania może uczynić jeden z nich miejscem zapisu pobrań. Jeśli zmienisz nazwę woluminu w StartOS, ścieżki zapisane przez NZBGet podążą za nią. Akcja Ustaw miejsce pobierania może też przechowywać nieukończone pobrania w pamięci własnej NZBGet, dzięki czemu dysk zewnętrzny otrzymuje każdy gotowy plik w jednym przebiegu. Wymaga StartOS 0.4.3 lub nowszego.',
    fr_FR:
      'NZBGet peut désormais utiliser les volumes partagés de StartOS. Chaque volume auquel vous lui donnez accès apparaît dans NZBGet sous /mnt/volumes, sous son nom, et Définir le dossier de téléchargement peut en faire l’endroit où les téléchargements sont enregistrés. Si vous renommez un volume dans StartOS, les chemins enregistrés par NZBGet le suivent. Définir le dossier de téléchargement peut aussi garder les téléchargements inachevés sur le stockage propre à NZBGet, de sorte qu’un disque externe reçoit chaque fichier terminé en une seule passe. Nécessite StartOS 0.4.3 ou ultérieur.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
