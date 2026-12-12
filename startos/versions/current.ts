import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '26.3:4',
  releaseNotes: {
    en_US:
      'Backups no longer include partially downloaded files kept on local storage, making them smaller and faster. If an unfinished download fails after a restore, download it again from NZBGet’s history.',
    es_ES:
      'Las copias de seguridad ya no incluyen los archivos descargados parcialmente que se guardan en el almacenamiento local, por lo que son más pequeñas y rápidas. Si una descarga sin terminar falla después de una restauración, vuelva a descargarla desde el historial de NZBGet.',
    de_DE:
      'Sicherungen enthalten keine teilweise heruntergeladenen Dateien im lokalen Speicher mehr und sind dadurch kleiner und schneller. Schlägt ein unvollständiger Download nach einer Wiederherstellung fehl, laden Sie ihn erneut aus dem Verlauf von NZBGet herunter.',
    pl_PL:
      'Kopie zapasowe nie zawierają już częściowo pobranych plików przechowywanych lokalnie, dzięki czemu są mniejsze i szybsze. Jeśli niedokończone pobieranie nie powiedzie się po przywróceniu, pobierz je ponownie z historii NZBGet.',
    fr_FR:
      'Les sauvegardes n’incluent plus les fichiers partiellement téléchargés conservés sur le stockage local, ce qui les rend plus petites et plus rapides. Si un téléchargement inachevé échoue après une restauration, relancez-le depuis l’historique de NZBGet.',
  },
  migrations: {
    up: async ({ effects }) => {},
    down: IMPOSSIBLE,
  },
})
