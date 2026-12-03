# Cómo publicar un modpack

Para tu documentación. Arma el pack en Prism como siempre; esto es todo lo que cambia.

## Cada vez que publiques

1. **Prism**: abre la instancia, haz tus cambios y pruébala. Luego **Exportar instancia → Modrinth (.mrpack)**.
2. **PowerShell**, en la carpeta del repo `fdz-modpacks`:

   ```powershell
   py tools/publicar.py "C:\ruta\mi-pack.mrpack" --pack keo-1211 --subir patch --notas "Qué cambió en esta versión"
   ```

   * `--subir patch` sube la versión (1.4.0 → 1.4.1); usa `minor` o `major` para cambios mayores, o `--version 2.0.0`.
   * Agrega `--simular` para ver el resumen sin escribir nada.
   * Si hay un mundo nuevo: `--mundo "C:\ruta\saves\MiMundo"`.
3. Lee el resumen: mods agregados y quitados, configs que cambiaron, mods propios.
   * Si dice que un mod de CurseForge **no permite descargarlo desde otros programas**, no se publicó nada: quita ese mod
     o busca uno equivalente en Modrinth, vuelve a exportar y repite.
4. **GitHub Desktop**: revisa los cambios, *Commit* y **Push**. En uno o dos minutos está publicado.
5. Los jugadores no hacen nada: la próxima vez que pulsen **Jugar**, el launcher baja solo lo que cambió.

## Lo que se hace una sola vez por pack

* Edita `packs/<id>/fdz.json`: `descripcion`, `ram-minima-mb`, `ram-recomendada-mb`, `servidor`, `primera-vez` (configs
  de cliente que no se deben pisar, como el minimapa), `forzar` (archivos que siempre deben quedar como los tuyos, como
  `kubejs/**`) y `excluir` (carpetas generadas por mods dentro de `config`).
* Pon un `icon.png` en `packs/<id>/`.
* Opcional: `packs/<id>/news.json` con las noticias del pack.

## Configs y RAM: qué le llega al jugador

* **Configs**: si el jugador no tocó un archivo, le llega tu cambio. Si lo cambió, se queda con el suyo. Lo que está en
  `forzar` (y los mods) siempre queda como el tuyo.
* **RAM**: cambia `ram-recomendada-mb` en `fdz.json` y publica una versión nueva: les cambia a todos los que no eligieron
  su propia RAM en el launcher.
* Cualquier cambio en `fdz.json` llega **solo al publicar una versión nueva**.

## Si algo no sale

* *"Hay N mods que no están en Modrinth..."* → falta la clave de CurseForge en `tools/.env` (ver el README).
* *"La versión X ya está publicada"* → usa `--subir` o una versión nueva.
* *"pesa más de 100 MiB"* → GitHub no admite ese archivo; agrégalo a `excluir` o súbelo por otro medio.
* Algo se ve raro en el launcher → mira el log del juego (menú *Ayuda → Ver log del launcher*): ahí queda escrito qué
  pasó al sincronizar el pack.
