# FDZ Modpacks
sitio = https://frankodiazdev.github.io/fdz-modpacks/

Repo de los modpacks de FDZ Launcher. GitHub Pages lo publica como un sitio estático y el launcher de los
jugadores lo lee para **instalar los packs, actualizarlos y mostrar su ficha**. Tú armas cada pack en Prism y lo
publicas con un comando.

> Este repo es **público**. Nada de lo que hay aquí es secreto: ni los configs ni, para los packs ocultos, sus archivos.
> Lo único que no debe subirse nunca es tu clave de CurseForge y los códigos de acceso (están en `.gitignore`).

## Qué hay aquí

```
index.json                  Lista general de packs (la genera el comando; no se edita a mano)
packs/<id>/
  pack.toml, index.toml     Formato packwiz: qué archivos tiene el pack y su hash
  fdz.json                  Datos del pack: nombre, descripción, versiones, RAM mínima, servidor, mundos...
  news.json                 Noticias del pack (las escribes tú)
  icon.png                  Ícono del pack (lo pones tú)
  mods/*.pw.toml            Un mod de Modrinth o CurseForge: solo su enlace y su hash
  mods/<propio>.jar         Solo tus mods propios, que no están en ninguna plataforma
  config/, defaultconfigs/, kubejs/, coremods/, options.txt
  mundos/<nombre>.zip       El mundo del pack, si lleva uno
tools/publicar.py           El comando de publicar
```

## Puesta en marcha (una sola vez)

1. **Crea el repo en GitHub** como público, con el nombre `fdz-modpacks` (el launcher espera
   `https://frankodiazdev.github.io/fdz-modpacks/`; si usas otro nombre, hay que compilar el launcher con
   `-DLauncher_FDZ_PACKS_URL=...`). Clónalo con GitHub Desktop y copia aquí el contenido de esta carpeta.
2. **Activa Pages**: Settings → Pages → *Build and deployment* → Source: **Deploy from a branch** → Branch: `main`,
   carpeta `/ (root)` → Save. El archivo `.nojekyll` evita que GitHub procese el sitio con Jekyll.
3. **Clave de CurseForge** (solo si tus packs llevan mods de CurseForge): crea una en https://console.curseforge.com
   y ponla en `tools/.env` (copia `tools/.env.example`). El comando la usa para saber si un jar es de CurseForge y
   si permite descargarlo; el launcher de los jugadores **no** necesita ninguna clave.
4. Python 3.11 o más nuevo (`py --version`). No hay que instalar nada más.

## Publicar un pack

1. En Prism: **Exportar instancia → Modrinth (.mrpack)**. La versión que te pide da igual (usa `--version` o `--subir`).
2. Ejecuta (desde la carpeta del repo):

```powershell
py tools/publicar.py "C:\ruta\mi-pack.mrpack" --pack keo-1211 --subir patch --notas "Se agregó X y se corrigió Y"
```

   Antes de escribir nada puedes ver qué haría con `--simular`.
3. El comando te muestra un resumen: mods agregados y quitados, configs que cambiaron, mods propios con su peso.
4. Abre **GitHub Desktop**, revisa los cambios, haz *Commit* y **Push**. En uno o dos minutos Pages lo publica y a los
   jugadores les llega solo la próxima vez que pulsen **Jugar**.

La primera vez de un pack, el comando crea `packs/<id>/fdz.json` con valores por defecto: edítalo (descripción, RAM
mínima, servidor...) y pon un `icon.png` en la carpeta del pack.

### Opciones

| Opción | Para qué |
|---|---|
| `--pack <id>` | Id del pack: minúsculas, números y guiones (por ejemplo `keo-1211`). Es la carpeta `packs/<id>/`. |
| `--version 1.5.0` / `--subir patch\|minor\|major` | La versión nueva. Hay que dar una de las dos; no repite una versión ya publicada. |
| `--notas "..."` | Novedades de esta versión: es lo que ven los jugadores en la ficha. |
| `--mundo <carpeta>` | Incluye un mundo de `saves/` (ver *Mundos*). |
| `--ocultar` | El pack queda oculto (ver *Packs ocultos*). |
| `--nuevo-codigo` | En un pack oculto, genera un código nuevo. |
| `--simular` | Muestra el informe sin escribir nada. |

### Qué hace el comando, paso a paso

1. Lee el `.mrpack`: versión de Minecraft y loader (NeoForge, Forge, Fabric o Quilt).
2. De la carpeta del juego solo toma `config`, `defaultconfigs`, `kubejs`, `coremods` y `options.txt`. Todo lo demás
   (`diorama`, cachés, logs, `saves`, `_borrar_mods`...) se queda fuera. Los patrones de `excluir` quitan más cosas.
3. **Mods de Modrinth**: quedan como enlace + hash. **Mods de CurseForge**: se identifican por su huella en la API
   de CurseForge y quedan como enlace + hash; **no se sube el jar**. Los que no están en ninguna plataforma son
   **propios** y van como archivo. Los mods solo de servidor se descartan.
4. Si un mod de CurseForge **no permite descargarlo desde otros programas**, el comando **se detiene**, te dice
   cuál es (con el enlace a su página) y **no escribe nada**. Tienes que quitarlo o reemplazarlo en Prism.
5. Genera `index.toml` (con el hash de cada archivo), `pack.toml`, `fdz.json` y actualiza `index.json`. Nunca usa git.

## `fdz.json`: lo que editas tú y lo que pone el comando

```json
{
  "formato": 1,
  "id": "keo-1211",
  "nombre": "KEO",
  "descripcion": "Texto corto que se ve en la ficha.",
  "icono": "icon.png",
  "ram-minima-mb": 4096,
  "ram-recomendada-mb": 6144,
  "mundos": { "politica": "primera-vez" },
  "servidor": { "nombre": "Servidor KEO", "direccion": "play.ejemplo.com" },
  "primera-vez": ["options.txt", "config/xaero/**"],
  "forzar": ["kubejs/**"],
  "excluir": ["config/tanshugetrees/dev/**", "config/inventory-particles/cache/**"],
  "incluir": [],
  "oculto": false
}
```

* **Los editas tú**: `nombre`, `descripcion`, `icono`, `ram-minima-mb`, `ram-recomendada-mb`, `mundos.politica`,
  `servidor`, `primera-vez`, `forzar`, `excluir`, `incluir`, `oculto`.
* **Los pone el comando** (no los toques): `version`, `minecraft`, `loader`, `notas`, `actualizado`,
  `mundos.archivos`, `servidor.direcciones-anteriores` y `servidor.direccion-publicada`, `codigo-hash`.
* **Qué pasa con las configs al actualizar.** Por defecto, cada archivo del pack (configs, `kubejs`, `defaultconfigs`...)
  **respeta los cambios del jugador**: si el jugador no lo tocó, le llega tu versión nueva; si lo cambió, se queda con
  la suya (el log del juego lo avisa). Si lo borra, vuelve el tuyo. Ojo: es por archivo completo, no por opción: si el
  jugador cambió una línea de un archivo, no le llegan tus cambios a ese archivo.
* `forzar`: archivos que **siempre** quedan como en el pack, aunque el jugador los cambie. Úsalo para lo que tiene que
  coincidir con el servidor (por ejemplo `kubejs/**`). Los mods (`mods/`) siempre están forzados.
* `primera-vez`: archivos que se instalan **solo la primera vez**. Si el archivo ya existe en el PC del jugador no se
  pisa, y si lo quitas del pack no se borra. Por defecto `options.txt`; agrega los configs de cliente (minimapa...).
  Los configs que tú sigues ajustando **no** van aquí: con lo de arriba ya no hace falta.
* `excluir` e `incluir`: patrones (`*` no cruza carpetas, `**` sí). Con `incluir` agregas otra carpeta o archivo de
  la raíz del juego (por ejemplo `"resourcepacks"`). Nunca pasan `saves`, `screenshots`, `logs`, `crash-reports` ni `servers.dat`.
* `servidor`: se agrega a la lista de multijugador. Si cambias `direccion`, el comando guarda la anterior en
  `direcciones-anteriores` y a los jugadores se les actualiza sola la entrada, sin perder sus otros servidores.
  Lo más cómodo a largo plazo es usar un dominio, para que la IP pueda cambiar sin tocar nada.
* RAM:
  * `ram-recomendada-mb`: la RAM que se le pone a cada jugador. **Si la cambias y publicas, les cambia a todos**, salvo a
    quien eligió la suya en el launcher. Nunca pasa del 75% de la RAM del PC del jugador. Si no la pones, se usa la que
    el launcher usaría por defecto (4 GB en la mayoría de PCs).
  * `ram-minima-mb`: el piso. Nadie juega con menos, ni siquiera quien eligió la suya.
  * El jugador puede elegir otra en el launcher (entre el mínimo y la RAM de su PC); con **Usar la recomendada** vuelve
    a la tuya.
  * Como todo lo de `fdz.json`, un cambio de RAM llega **solo al publicar una versión nueva** (`--subir patch`).

## Mundos

`--mundo "C:\ruta\saves\MiMundo"` comprime el mundo (con `level.dat` en la raíz del `.zip`) en `mundos/MiMundo.zip`.
`mundos.politica` decide qué pasa en el PC del jugador:

* `primera-vez`: se instala una vez; después el mundo es del jugador (no se reemplaza ni vuelve si lo borra).
* `reemplazar`: se reemplaza **cada vez que publicas una versión nueva del mundo**, es decir, cada vez que usas
  `--mundo`. Si publicas una versión del pack sin `--mundo`, el mundo no cambia y no se toca el progreso de nadie.
  El mundo anterior queda como `saves/<nombre> (respaldo)`.

Las partidas, capturas y demás datos del jugador nunca se tocan. **Límite**: GitHub no admite archivos de más de
100 MiB; el comando se detiene si el `.zip` del mundo (o cualquier archivo) los pasa.

## Noticias

`packs/<id>/news.json` (lo escribes tú; el comando no lo toca):

```json
{
  "formato": 1,
  "noticias": [
    { "fecha": "2026-11-29", "titulo": "Nueva temporada", "texto": "El servidor reinicia el sábado." }
  ]
}
```

El launcher muestra el título de la más reciente en el pie de la ventana y todas (hasta 20) al hacer clic.

## Packs ocultos

`--ocultar` deja el pack fuera de la lista pública: en `index.json` solo aparecen su id y el hash de su código; el
nombre, la descripción y las versiones están en su propia carpeta. El comando genera un **código largo y aleatorio**
y lo muestra **una sola vez** (también lo anota en `tools/codigos.txt`, que no se sube). Los jugadores lo escriben en
*Código de acceso…*; tú lo ves sin código con **Ctrl+Shift+A**.

> Como el repo es público, **un código solo esconde el pack de la lista, no lo protege**: cualquiera que lea el repo
> ve la carpeta y sus archivos. Úsalo para esconder, no para guardar secretos.

## Límites de GitHub a tener en cuenta

* Un archivo del repo: aviso a 50 MiB, **bloqueo a 100 MiB**. Recomendado: repo de menos de 1 GB.
* Pages: sitio publicado de hasta **1 GB**, 100 GB de ancho de banda al mes (límite blando).
* Los mods de Modrinth y CurseForge **no** pasan por tu sitio (el launcher los baja de sus propias CDN); solo tus mods
  propios, configs y mundos. Cada versión de un archivo propio queda en el historial de git para siempre.
* Pages guarda las respuestas 10 minutos: el launcher ya lo tiene en cuenta (pide cada archivo por su hash).

## Pruebas

```powershell
py -m unittest tools/test_publicar.py -v
```
