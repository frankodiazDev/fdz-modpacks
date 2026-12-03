#!/usr/bin/env python3
"""Publica un modpack exportado desde Prism en el repo de modpacks de FDZ Launcher.

Uso:
    py tools/publicar.py "C:\\ruta\\mi-pack.mrpack" --pack keo-1211 --subir patch --notas "Se agregó X"
    py tools/publicar.py "C:\\ruta\\mi-pack.mrpack" --pack keo-1211 --version 1.5.0 --mundo "C:\\ruta\\saves\\MiMundo"
    py tools/publicar.py ... --simular        # muestra el informe sin escribir nada

Convierte el .mrpack (Modrinth) de Prism en la carpeta packs/<id>/ del repo: los mods de Modrinth y de
CurseForge quedan como un .pw.toml con su URL y su hash (nunca se sube un jar de CurseForge), solo los mods
propios van como archivo, y de la carpeta del juego solo pasan config, defaultconfigs, kubejs y coremods
(más options.txt). Si un mod de CurseForge no permite descargarlo desde otros programas, se detiene, te dice
cuál es y no escribe nada.

No usa git: escribe archivos y tú los revisas en GitHub Desktop y haces Push.
Más detalles en el README.md.
"""
import argparse
import hashlib
import json
import os
import re
import secrets
import shutil
import sys
import tomllib
import urllib.error
import urllib.request
import zipfile
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
PACKS = RAIZ / "packs"
INDEX_JSON = RAIZ / "index.json"

FORMATO = 1
LIMITE_GITHUB = 100 * 1024 * 1024  # GitHub rechaza archivos de más de 100 MiB
AVISO_GITHUB = 50 * 1024 * 1024  # y avisa a partir de 50 MiB

# De la carpeta del juego del export solo pasa esto (lista blanca); lo demás (diorama, caché, logs, saves...) no.
CARPETAS_PERMITIDAS = ["config", "defaultconfigs", "kubejs", "coremods"]
ARCHIVOS_PERMITIDOS = ["options.txt"]
# Datos del jugador: ningún pack puede traerlos ni siquiera por "incluir".
PROHIBIDAS = {"saves", "screenshots", "logs", "crash-reports", "server-resource-packs", "servers.dat", "servers.dat_old"}

LOADERS = {"neoforge": "neoforge", "forge": "forge", "fabric-loader": "fabric", "quilt-loader": "quilt"}
USER_AGENT = "FDZModpacks-publicar/1.0"
ALFABETO_CODIGO = "abcdefghjkmnpqrstuvwxyz23456789"  # sin letras ni números que se confundan
ICONO_POR_DEFECTO = "icon.png"


class Fallo(Exception):
    """Error que se le explica al usuario (código de salida 1)."""


class ModsBloqueados(Exception):
    """Mods de CurseForge que no se pueden descargar desde otros programas (código de salida 2)."""

    def __init__(self, bloqueados):
        super().__init__("mods bloqueados")
        self.bloqueados = bloqueados


# --------------------------------------------------------------------------- utilidades

def es_ruta_segura(ruta: str) -> bool:
    """Mismas reglas que valida el launcher al leer index.toml: relativa, con '/', sin '..', sin nombres de Windows raros."""
    if not ruta or len(ruta) > 240 or "\\" in ruta or ":" in ruta or ruta.startswith("/"):
        return False
    if any(ord(c) < 0x20 for c in ruta):
        return False
    reservados = {"con", "prn", "aux", "nul"} | {f"com{i}" for i in range(1, 10)} | {f"lpt{i}" for i in range(1, 10)}
    for segmento in ruta.split("/"):
        if segmento in ("", ".", "..") or segmento.endswith((".", " ")):
            return False
        if segmento.split(".")[0].lower() in reservados:
            return False
    return True


def nombre_mundo_valido(nombre: str) -> bool:
    reservados = {"con", "prn", "aux", "nul"} | {f"com{i}" for i in range(1, 10)} | {f"lpt{i}" for i in range(1, 10)}
    return bool(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 _.-]{0,63}", nombre)) and not nombre.endswith((".", " ")) \
        and nombre.split(".")[0].lower() not in reservados


def toml_str(texto: str) -> str:
    return json.dumps(texto, ensure_ascii=True)  # una cadena JSON es una cadena básica de TOML válida


def sha(datos: bytes, algoritmo: str) -> str:
    return hashlib.new(algoritmo, datos).hexdigest()


def murmur2_curseforge(datos: bytes) -> int:
    """Huella de CurseForge: MurmurHash2 de 32 bits, semilla 1, sin contar los bytes 9, 10, 13 y 32."""
    m, mask = 0x5BD1E995, 0xFFFFFFFF
    buf = datos.translate(None, b"\t\n\r ")
    largo = len(buf)
    h = (1 ^ largo) & mask
    i = 0
    while largo - i >= 4:
        k = int.from_bytes(buf[i:i + 4], "little")
        k = (k * m) & mask
        k ^= k >> 24
        k = (k * m) & mask
        h = ((h * m) & mask) ^ k
        i += 4
    resto = largo - i
    if resto == 3:
        h ^= buf[i + 2] << 16
    if resto >= 2:
        h ^= buf[i + 1] << 8
    if resto >= 1:
        h ^= buf[i]
        h = (h * m) & mask
    h ^= h >> 13
    h = (h * m) & mask
    h ^= h >> 15
    return h


def glob_a_regex(patron: str) -> re.Pattern:
    """'*' no cruza carpetas, '**' sí, '?' es un carácter; sin distinguir mayúsculas (como Windows)."""
    salida, i = "", 0
    while i < len(patron):
        c = patron[i]
        if patron.startswith("**/", i):
            salida += "(?:.*/)?"
            i += 3
        elif patron.startswith("**", i):
            salida += ".*"
            i += 2
        elif c == "*":
            salida += "[^/]*"
            i += 1
        elif c == "?":
            salida += "[^/]"
            i += 1
        else:
            salida += re.escape(c)
            i += 1
    return re.compile(salida + r"\Z", re.IGNORECASE)


def coincide(ruta: str, patrones) -> bool:
    return any(glob_a_regex(p).match(ruta) for p in patrones)


def slug(nombre_archivo: str) -> str:
    base = re.sub(r"\.(jar|zip|litemod)$", "", nombre_archivo, flags=re.IGNORECASE)
    limpio = re.sub(r"[^a-z0-9._-]+", "-", base.lower()).strip("-.")
    return limpio or "mod"


def tamano_legible(n: int) -> str:
    return f"{n / (1024 * 1024):.1f} MB" if n >= 1024 * 1024 else f"{n / 1024:.0f} KB"


# --------------------------------------------------------------------------- red (reemplazable en las pruebas)

def post_json(url: str, cuerpo: dict, cabeceras: dict | None = None) -> dict:
    datos = json.dumps(cuerpo).encode()
    peticion = urllib.request.Request(url, data=datos, method="POST")
    peticion.add_header("Content-Type", "application/json")
    peticion.add_header("Accept", "application/json")
    peticion.add_header("User-Agent", USER_AGENT)
    for clave, valor in (cabeceras or {}).items():
        peticion.add_header(clave, valor)
    try:
        with urllib.request.urlopen(peticion, timeout=60) as respuesta:
            return json.loads(respuesta.read())
    except urllib.error.HTTPError as error:
        raise Fallo(f"{url} respondió {error.code}. {'Revisa tu clave de CurseForge.' if error.code in (401, 403) else ''}".strip())
    except (urllib.error.URLError, TimeoutError) as error:
        raise Fallo(f"No se pudo consultar {url}: {error}")


def consultar_modrinth(hashes_sha512: list, post=post_json) -> dict:
    """hash sha512 -> {'url', 'nombre'} para los jars que existen en Modrinth."""
    if not hashes_sha512:
        return {}
    respuesta = post("https://api.modrinth.com/v2/version_files", {"hashes": hashes_sha512, "algorithm": "sha512"})
    encontrados = {}
    for hash_buscado, version in respuesta.items():
        for archivo in version.get("files", []):
            if archivo.get("hashes", {}).get("sha512") == hash_buscado:
                encontrados[hash_buscado] = {"url": archivo["url"], "nombre": archivo.get("filename", "")}
    return encontrados


def consultar_curseforge(huellas: list, clave: str, post=post_json) -> dict:
    """huella murmur2 -> archivo de CurseForge, para los jars que existen allí."""
    if not huellas:
        return {}
    respuesta = post("https://api.curseforge.com/v1/fingerprints", {"fingerprints": huellas}, {"x-api-key": clave})
    encontrados = {}
    for coincidencia in respuesta.get("data", {}).get("exactMatches", []):
        archivo = coincidencia.get("file", {})
        if "fileFingerprint" in archivo:
            encontrados[int(archivo["fileFingerprint"])] = archivo
    return encontrados


# --------------------------------------------------------------------------- lectura del .mrpack

def leer_mrpack(ruta: Path):
    try:
        zip_ = zipfile.ZipFile(ruta)
    except (zipfile.BadZipFile, FileNotFoundError, OSError) as error:
        raise Fallo(f"No se pudo abrir {ruta}: {error}")
    try:
        indice = json.loads(zip_.read("modrinth.index.json"))
    except (KeyError, json.JSONDecodeError):
        raise Fallo(f"{ruta.name} no parece un .mrpack: falta modrinth.index.json.")
    if indice.get("formatVersion") != 1 or indice.get("game") != "minecraft":
        raise Fallo("El .mrpack no es de Minecraft o es de un formato que este comando no conoce (formatVersion 1).")
    return zip_, indice


def leer_dependencias(indice: dict):
    deps = indice.get("dependencies", {})
    minecraft = deps.get("minecraft")
    loaders = [(LOADERS[k], v) for k, v in deps.items() if k in LOADERS]
    if not minecraft:
        raise Fallo("El .mrpack no dice la versión de Minecraft.")
    if len(loaders) != 1:
        raise Fallo(f"El .mrpack tiene que traer exactamente un loader (NeoForge, Forge, Fabric o Quilt); trae {len(loaders)}.")
    return minecraft, loaders[0][0], loaders[0][1]


# --------------------------------------------------------------------------- fdz.json (datos del pack)

def plantilla_fdz(id_pack: str, nombre: str) -> dict:
    return {
        "formato": FORMATO,
        "id": id_pack,
        "nombre": nombre,
        "descripcion": "",
        "icono": ICONO_POR_DEFECTO,
        "ram-minima-mb": 4096,
        "mundos": {"politica": "primera-vez"},
        "servidor": None,
        "primera-vez": ["options.txt"],
        "forzar": [],
        "excluir": [],
        "incluir": [],
        "oculto": False,
    }


def leer_fdz(carpeta: Path):
    archivo = carpeta / "fdz.json"
    if not archivo.exists():
        return None
    try:
        return json.loads(archivo.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise Fallo(f"{archivo} no es un JSON válido: {error}")


def subir_version(actual: str, tipo: str) -> str:
    partes = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)", actual or "")
    if not partes:
        raise Fallo(f"La versión actual ({actual!r}) no es del tipo 1.2.3: usa --version para fijarla.")
    mayor, menor, parche = map(int, partes.groups())
    if tipo == "major":
        return f"{mayor + 1}.0.0"
    if tipo == "minor":
        return f"{mayor}.{menor + 1}.0"
    return f"{mayor}.{menor}.{parche + 1}"


# --------------------------------------------------------------------------- construcción del pack

@dataclass
class Entrada:
    """Un archivo que el launcher instala: ruta dentro del juego, su contenido y cómo se trata."""
    ruta: str
    datos: bytes
    preserve: bool = False
    metafile: bool = False
    force: bool = False  # siempre queda como en el pack, aunque el jugador lo cambie


@dataclass
class Resultado:
    entradas: list = field(default_factory=list)
    modrinth: list = field(default_factory=list)  # (ruta del .pw.toml, nombre)
    curseforge: list = field(default_factory=list)
    propios: list = field(default_factory=list)  # (ruta, tamaño)
    omitidos_servidor: list = field(default_factory=list)
    omitidos_desactivados: list = field(default_factory=list)
    avisos: list = field(default_factory=list)
    mundo_zip: bytes | None = None
    mundo_nombre: str | None = None


def pw_toml(nombre: str, archivo: str, lado: str, url: str, sha512: str, extra: str = "") -> str:
    return (f"name = {toml_str(nombre)}\nfilename = {toml_str(archivo)}\nside = {toml_str(lado)}\n\n[download]\n"
            f"hash-format = \"sha512\"\nhash = {toml_str(sha512)}\nurl = {toml_str(url)}\n{extra}")


def agregar_mod(resultado: Resultado, usados: set, carpeta: str, archivo: str, contenido: str, nombre: str, lista: list):
    base = slug(archivo)
    candidato, n = base, 2
    while f"{carpeta}/{candidato}.pw.toml".lower() in usados:
        candidato = f"{base}-{n}"
        n += 1
    ruta = f"{carpeta}/{candidato}.pw.toml"
    usados.add(ruta.lower())
    resultado.entradas.append(Entrada(ruta, contenido.encode("utf-8"), metafile=True))
    lista.append((ruta, nombre))


def procesar_mods(zip_: zipfile.ZipFile, indice: dict, resultado: Resultado, clave_cf: str | None, modrinth=consultar_modrinth,
                  curseforge=consultar_curseforge):
    usados: set = set()

    # 1. Lo que Prism ya resolvió en Modrinth (files[]): URL y sha512 vienen en el propio export.
    for archivo in indice.get("files", []):
        ruta = archivo.get("path", "").replace("\\", "/")
        if not es_ruta_segura(ruta):
            raise Fallo(f"El .mrpack trae una ruta no válida en files[]: {ruta!r}")
        env = archivo.get("env") or {}
        if env.get("client") == "unsupported":
            resultado.omitidos_servidor.append(ruta)  # mod solo de servidor: no va en el cliente
            continue
        if env.get("client") == "optional":
            # Prism exporta así los mods desactivados (.jar.disabled). Un pack de FDZ no tiene mods opcionales: no va.
            resultado.omitidos_desactivados.append(ruta)
            continue
        urls = archivo.get("downloads") or []
        sha512 = (archivo.get("hashes") or {}).get("sha512")
        if not urls or not sha512 or not urls[0].startswith("https://"):
            raise Fallo(f"{ruta}: el .mrpack no trae una URL https y un sha512 para descargarlo.")
        carpeta, _, nombre_archivo = ruta.rpartition("/")
        if not carpeta:
            raise Fallo(f"{ruta}: los archivos de files[] tienen que estar dentro de una carpeta.")
        nombre = re.sub(r"\.(jar|zip)$", "", nombre_archivo)
        agregar_mod(resultado, usados, carpeta, nombre_archivo, pw_toml(nombre, nombre_archivo, "both", urls[0], sha512), nombre,
                    resultado.modrinth)

    # 2. Los jars que Prism metió en overrides/mods: se buscan en Modrinth y, si no, en CurseForge.
    jars = {}
    for nombre in zip_.namelist():
        for prefijo in ("overrides/", "client-overrides/"):
            if nombre.startswith(prefijo + "mods/") and nombre.lower().endswith(".jar"):
                jars[nombre[len(prefijo) + len("mods/"):]] = nombre  # client-overrides pisa a overrides
    contenidos = {}
    for nombre_archivo, entrada_zip in sorted(jars.items()):
        if "/" in nombre_archivo:
            continue  # subcarpetas de mods/: no son mods sueltos
        contenidos[nombre_archivo] = zip_.read(entrada_zip)

    por_sha512 = {sha(datos, "sha512"): nombre for nombre, datos in contenidos.items()}
    en_modrinth = modrinth(list(por_sha512))
    pendientes = {nombre: datos for nombre, datos in contenidos.items() if sha(datos, "sha512") not in en_modrinth}

    for hash_512, info in en_modrinth.items():
        nombre_archivo = por_sha512[hash_512]
        agregar_mod(resultado, usados, "mods", nombre_archivo,
                    pw_toml(re.sub(r"\.jar$", "", nombre_archivo), nombre_archivo, "both", info["url"], hash_512),
                    re.sub(r"\.jar$", "", nombre_archivo), resultado.modrinth)

    bloqueados = []
    if pendientes:
        if not clave_cf:
            raise Fallo("Hay %d mods que no están en Modrinth y no puedo saber si son de CurseForge o propios sin una clave de "
                        "CurseForge. Ponla en tools/.env (CURSEFORGE_API_KEY=...) o en la variable de entorno CURSEFORGE_API_KEY.\n"
                        "Mods: %s" % (len(pendientes), ", ".join(sorted(pendientes))))
        huellas = {nombre: murmur2_curseforge(datos) for nombre, datos in pendientes.items()}
        encontrados = curseforge(sorted(set(huellas.values())), clave_cf)
        for nombre_archivo, datos in sorted(pendientes.items()):
            archivo_cf = encontrados.get(huellas[nombre_archivo])
            if archivo_cf is None:
                # No está en ninguna plataforma: es un mod propio y va como archivo.
                resultado.entradas.append(Entrada(f"mods/{nombre_archivo}", datos, force=True))
                resultado.propios.append((f"mods/{nombre_archivo}", len(datos)))
                continue
            url = archivo_cf.get("downloadUrl")
            if not url:
                bloqueados.append({"archivo": nombre_archivo, "proyecto": archivo_cf.get("modId"),
                                   "pagina": f"https://www.curseforge.com/projects/{archivo_cf.get('modId')}"})
                continue
            if not url.startswith("https://"):
                raise Fallo(f"{nombre_archivo}: CurseForge dio una URL que no es https: {url}")
            agregar_mod(resultado, usados, "mods", nombre_archivo,
                        pw_toml(re.sub(r"\.jar$", "", nombre_archivo), nombre_archivo, "both", url, sha(datos, "sha512"),
                                f"\n[update.curseforge]\nfile-id = {int(archivo_cf['id'])}\nproject-id = {int(archivo_cf['modId'])}\n"),
                        re.sub(r"\.jar$", "", nombre_archivo), resultado.curseforge)
    if bloqueados:
        raise ModsBloqueados(bloqueados)


def copiar_configuracion(zip_: zipfile.ZipFile, fdz: dict, resultado: Resultado):
    permitidas_carpetas = set(CARPETAS_PERMITIDAS) | {x for x in fdz.get("incluir", []) if "." not in x}
    permitidos_archivos = set(ARCHIVOS_PERMITIDOS) | {x for x in fdz.get("incluir", []) if "." in x}
    excluir = fdz.get("excluir", [])
    primera_vez = fdz.get("primera-vez", ["options.txt"])
    forzar = fdz.get("forzar", [])
    archivos = {}
    for nombre in zip_.namelist():
        if nombre.endswith("/"):
            continue
        for prefijo in ("overrides/", "client-overrides/"):  # el segundo pisa al primero
            if not nombre.startswith(prefijo):
                continue
            ruta = nombre[len(prefijo):]
            primero = ruta.split("/")[0]
            if primero.lower() in PROHIBIDAS or ruta.lower() in PROHIBIDAS:
                continue
            if primero == "mods" or not es_ruta_segura(ruta):
                continue
            if primero not in permitidas_carpetas and ruta not in permitidos_archivos:
                continue
            if coincide(ruta, excluir):
                continue
            archivos[ruta] = nombre
    for ruta, nombre in sorted(archivos.items()):
        datos = zip_.read(nombre)
        if len(datos) > LIMITE_GITHUB:
            raise Fallo(f"{ruta} pesa {tamano_legible(len(datos))}: GitHub no admite archivos de más de 100 MiB. Agrégalo a "
                        f"\"excluir\" en fdz.json o súbelo por otro medio.")
        if len(datos) > AVISO_GITHUB:
            resultado.avisos.append(f"{ruta} pesa {tamano_legible(len(datos))} (GitHub avisa desde 50 MiB).")
        preserve = coincide(ruta, primera_vez)
        force = coincide(ruta, forzar)
        if preserve and force:
            resultado.avisos.append(f'{ruta} está en "primera-vez" y en "forzar": queda como "primera-vez".')
            force = False
        resultado.entradas.append(Entrada(ruta, datos, preserve=preserve, force=force))


def comprimir_mundo(carpeta: Path):
    """Un .zip con la carpeta del mundo en la raíz. Determinista: el mismo mundo da siempre el mismo hash."""
    if not (carpeta / "level.dat").is_file():
        raise Fallo(f"{carpeta} no es un mundo de Minecraft (no tiene level.dat).")
    nombre = carpeta.name
    if not nombre_mundo_valido(nombre):
        raise Fallo(f"El nombre de la carpeta del mundo ({nombre!r}) no sirve: solo letras, números, espacio, punto, guion y guion bajo.")
    buffer = _io_bytes()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for archivo in sorted(p for p in carpeta.rglob("*") if p.is_file()):
            relativo = archivo.relative_to(carpeta).as_posix()
            if archivo.name == "session.lock":
                continue
            info = zipfile.ZipInfo(relativo, date_time=(2020, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, archivo.read_bytes())
    return nombre, buffer.getvalue()


def _io_bytes():
    import io
    return io.BytesIO()


# --------------------------------------------------------------------------- salida: index.toml, pack.toml, index.json

def generar_index_toml(entradas: list) -> str:
    texto = 'hash-format = "sha256"\n'
    for e in sorted(entradas, key=lambda e: e.ruta.lower()):
        texto += f"\n[[files]]\nfile = {toml_str(e.ruta)}\nhash = \"{sha(e.datos, 'sha256')}\"\n"
        if e.metafile:
            texto += "metafile = true\n"
        if e.preserve:
            texto += "preserve = true\n"
        if e.force:
            texto += "force = true\n"
    return texto


def generar_pack_toml(nombre: str, version: str, minecraft: str, loader: str, loader_version: str, index_toml: str) -> str:
    return (f"name = {toml_str(nombre)}\nversion = {toml_str(version)}\npack-format = \"packwiz:1.1.0\"\n\n[index]\n"
            f"file = \"index.toml\"\nhash-format = \"sha256\"\nhash = \"{sha(index_toml.encode('utf-8'), 'sha256')}\"\n\n"
            f"[versions]\nminecraft = {toml_str(minecraft)}\n{loader} = {toml_str(loader_version)}\n")


def generar_codigo() -> str:
    return "-".join("".join(secrets.choice(ALFABETO_CODIGO) for _ in range(4)) for _ in range(4))


def hash_codigo(codigo: str) -> str:
    return hashlib.sha256(codigo.strip().lower().encode("utf-8")).hexdigest()


# --------------------------------------------------------------------------- publicación completa

def publicar(args, modrinth=consultar_modrinth, curseforge=consultar_curseforge, raiz: Path = RAIZ, hoy: date | None = None) -> dict:
    packs = raiz / "packs"
    indice_json = raiz / "index.json"
    id_pack = args.pack
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,63}", id_pack):
        raise Fallo("El id del pack solo puede llevar minúsculas, números y guiones (máximo 64 caracteres).")
    carpeta_pack = packs / id_pack

    zip_, indice = leer_mrpack(Path(args.mrpack))
    minecraft, loader, loader_version = leer_dependencias(indice)

    anterior = leer_fdz(carpeta_pack)
    fdz = dict(anterior) if anterior else plantilla_fdz(id_pack, indice.get("name") or id_pack)
    if anterior is None:
        print(f"Es la primera vez que se publica {id_pack}: se crea packs/{id_pack}/fdz.json con valores por defecto. "
              f"Después edita la descripción, la RAM mínima, el servidor y el resto a mano.")

    # Versión
    if args.version:
        if not re.fullmatch(r"\d+\.\d+\.\d+", args.version):
            raise Fallo("La versión tiene que ser del tipo 1.2.3.")
        version = args.version
    elif args.subir:
        version = subir_version(fdz.get("version") or "", args.subir) if fdz.get("version") else "1.0.0"
    else:
        raise Fallo("Indica la versión: --version 1.2.3 o --subir patch|minor|major.")
    if anterior and anterior.get("version") == version:
        raise Fallo(f"La versión {version} ya está publicada. Usa otra (o --subir).")

    validar_ram(fdz)

    clave_cf = os.environ.get("CURSEFORGE_API_KEY") or cargar_env(raiz / "tools" / ".env").get("CURSEFORGE_API_KEY")

    resultado = Resultado()
    procesar_mods(zip_, indice, resultado, clave_cf, modrinth, curseforge)
    copiar_configuracion(zip_, fdz, resultado)

    # Mundo
    politica = (fdz.get("mundos") or {}).get("politica", "primera-vez")
    if politica not in ("primera-vez", "reemplazar"):
        raise Fallo('"mundos.politica" tiene que ser "primera-vez" o "reemplazar".')
    if args.mundo:
        resultado.mundo_nombre, resultado.mundo_zip = comprimir_mundo(Path(args.mundo))
        if len(resultado.mundo_zip) > LIMITE_GITHUB:
            raise Fallo(f"El mundo comprimido pesa {tamano_legible(len(resultado.mundo_zip))}: GitHub no admite archivos de más de "
                        f"100 MiB. Hay que bajarlo de tamaño o servirlo por otro medio (por ejemplo GitHub Releases).")
        if len(resultado.mundo_zip) > AVISO_GITHUB:
            resultado.avisos.append(f"El mundo pesa {tamano_legible(len(resultado.mundo_zip))} (GitHub avisa desde 50 MiB).")

    hoy = hoy or date.today()
    nuevo = construir_fdz(fdz, anterior, id_pack, version, minecraft, loader, loader_version, args, resultado, politica, hoy,
                          carpeta_pack)
    resolver_icono(nuevo, carpeta_pack, resultado)
    index_toml = generar_index_toml(resultado.entradas)
    pack_toml = generar_pack_toml(nuevo["nombre"], version, minecraft, loader, loader_version, index_toml)

    informe = construir_informe(carpeta_pack, resultado, id_pack, version, anterior, index_toml)

    codigo_nuevo = None
    if nuevo.get("oculto") and not nuevo.get("codigo-hash"):
        codigo_nuevo = generar_codigo()
        nuevo["codigo-hash"] = hash_codigo(codigo_nuevo)
    elif nuevo.get("oculto") and args.nuevo_codigo:
        codigo_nuevo = generar_codigo()
        nuevo["codigo-hash"] = hash_codigo(codigo_nuevo)
    if not nuevo.get("oculto"):
        nuevo.pop("codigo-hash", None)

    informe["codigo"] = codigo_nuevo
    informe["version"] = version
    if args.simular:
        informe["escrito"] = False
        return informe

    escribir_pack(raiz, packs, carpeta_pack, resultado, nuevo, pack_toml, index_toml, indice_json, codigo_nuevo)
    informe["escrito"] = True
    return informe


def validar_ram(fdz: dict):
    minima = fdz.get("ram-minima-mb", 0)
    recomendada = fdz.get("ram-recomendada-mb", 0)
    for nombre, valor in (("ram-minima-mb", minima), ("ram-recomendada-mb", recomendada)):
        if not isinstance(valor, int) or isinstance(valor, bool) or not 0 <= valor <= 1024 * 1024:
            raise Fallo(f'"{nombre}" en fdz.json tiene que ser un número de MB (por ejemplo 6144).')
    if recomendada and recomendada < minima:
        raise Fallo(f'"ram-recomendada-mb" ({recomendada}) no puede ser menor que "ram-minima-mb" ({minima}).')


def construir_fdz(fdz, anterior, id_pack, version, minecraft, loader, loader_version, args, resultado, politica, hoy, carpeta_pack):
    nuevo = dict(fdz)
    nuevo["formato"] = FORMATO
    nuevo["id"] = id_pack
    nuevo["version"] = version
    nuevo["minecraft"] = minecraft
    nuevo["loader"] = {"tipo": loader, "version": loader_version}
    nuevo["notas"] = args.notas or ""
    nuevo["actualizado"] = hoy.isoformat()
    if args.ocultar:
        nuevo["oculto"] = True

    # Servidor: si la dirección cambió, la anterior pasa a "direcciones-anteriores" para que a los jugadores se les actualice sola.
    # La dirección que se publicó la vez anterior queda anotada en "direccion-publicada" (la anota este comando): como tú
    # editas "direccion" a mano antes de publicar, es la única forma de saber cuál era la anterior.
    servidor = nuevo.get("servidor")
    if servidor:
        actual = servidor.get("direccion", "").strip()
        previas = list(servidor.get("direcciones-anteriores", []))
        vieja = (servidor.get("direccion-publicada") or "").strip()
        if vieja and vieja.lower() != actual.lower() and vieja not in previas:
            previas.append(vieja)
        servidor["direcciones-anteriores"] = [p for p in previas if p.strip().lower() != actual.lower()]
        servidor["direccion-publicada"] = actual
        nuevo["servidor"] = servidor
    else:
        nuevo.pop("servidor", None)

    # Mundos
    mundos = dict(nuevo.get("mundos") or {})
    mundos["politica"] = politica
    if resultado.mundo_zip is not None:
        # Un mundo nuevo reemplaza al de la publicación anterior; sin --mundo se conserva el que ya estaba.
        mundos["archivos"] = [{"nombre": resultado.mundo_nombre, "archivo": f"mundos/{resultado.mundo_nombre}.zip",
                               "sha256": sha(resultado.mundo_zip, "sha256")}]
    nuevo["mundos"] = mundos
    return nuevo


def resolver_icono(nuevo: dict, carpeta_pack: Path, resultado: Resultado):
    """Solo se publica un ícono que existe en packs/<id>/: si no, el launcher lo pediría y recibiría un 404.

    El ícono lo pones tú a mano en la carpeta del pack. Si "icono" está vacío pero ya hay un icon.png, se usa ese.
    """
    icono = (nuevo.get("icono") or "").strip() or ICONO_POR_DEFECTO
    if es_ruta_segura(icono) and (carpeta_pack / icono).is_file():
        nuevo["icono"] = icono
        return
    if nuevo.get("icono"):
        resultado.avisos.append(f"No está packs/{carpeta_pack.name}/{icono}: el pack se publica sin ícono. "
                                f"Copia la imagen ahí (por ejemplo el icon.png de la instancia de Prism) y vuelve a publicar.")
    else:
        resultado.avisos.append(f"El pack no tiene ícono. Para ponerle uno, copia una imagen a "
                                f"packs/{carpeta_pack.name}/{ICONO_POR_DEFECTO} y vuelve a publicar.")
    nuevo["icono"] = ""


def construir_informe(carpeta_pack: Path, resultado: Resultado, id_pack: str, version: str, anterior, index_toml: str) -> dict:
    nuevos = {e.ruta: sha(e.datos, "sha256") for e in resultado.entradas}
    viejos = {}
    viejos_nombres = {}
    index_anterior = carpeta_pack / "index.toml"
    if index_anterior.exists():
        try:
            for item in tomllib.loads(index_anterior.read_text(encoding="utf-8")).get("files", []):
                viejos[item["file"]] = item["hash"]
                if item.get("metafile"):
                    try:
                        datos = tomllib.loads((carpeta_pack / item["file"]).read_text(encoding="utf-8"))
                        viejos_nombres[item["file"]] = datos.get("filename", item["file"])
                    except (OSError, tomllib.TOMLDecodeError):
                        viejos_nombres[item["file"]] = item["file"]
        except (OSError, tomllib.TOMLDecodeError):
            pass
    nombres_nuevos = {}
    for e in resultado.entradas:
        if e.metafile:
            nombres_nuevos[e.ruta] = tomllib.loads(e.datos.decode("utf-8")).get("filename", e.ruta)

    def etiqueta(ruta, nombres):
        return nombres.get(ruta, ruta)

    agregados = sorted(r for r in nuevos if r not in viejos)
    quitados = sorted(r for r in viejos if r not in nuevos)
    cambiados = sorted(r for r in nuevos if r in viejos and nuevos[r] != viejos[r])
    return {
        "pack": id_pack,
        "primera_publicacion": anterior is None,
        "mods_agregados": [etiqueta(r, nombres_nuevos) for r in agregados if r.endswith(".pw.toml")],
        "mods_quitados": [etiqueta(r, viejos_nombres) for r in quitados if r.endswith(".pw.toml")],
        "archivos_agregados": [r for r in agregados if not r.endswith(".pw.toml")],
        "archivos_quitados": [r for r in quitados if not r.endswith(".pw.toml")],
        "archivos_cambiados": [r for r in cambiados if not r.endswith(".pw.toml")],
        "mods_modrinth": len(resultado.modrinth),
        "mods_curseforge": len(resultado.curseforge),
        "mods_propios": resultado.propios,
        "omitidos_servidor": resultado.omitidos_servidor,
        "omitidos_desactivados": resultado.omitidos_desactivados,
        "avisos": resultado.avisos,
        "mundo": resultado.mundo_nombre,
        "tamano_nuevo": sum(len(e.datos) for e in resultado.entradas if not e.metafile) + len(resultado.mundo_zip or b""),
    }


def escribir_pack(raiz: Path, packs: Path, carpeta_pack: Path, resultado: Resultado, nuevo: dict, pack_toml: str, index_toml: str,
                  indice_json: Path, codigo_nuevo):
    packs.mkdir(parents=True, exist_ok=True)
    temporal = packs / f".{carpeta_pack.name}.nuevo"
    if temporal.exists():
        shutil.rmtree(temporal)
    temporal.mkdir(parents=True)
    try:
        for e in resultado.entradas:
            destino = temporal / e.ruta
            destino.parent.mkdir(parents=True, exist_ok=True)
            destino.write_bytes(e.datos)
        (temporal / "index.toml").write_text(index_toml, encoding="utf-8", newline="\n")
        (temporal / "pack.toml").write_text(pack_toml, encoding="utf-8", newline="\n")
        (temporal / "fdz.json").write_text(json.dumps(nuevo, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")

        # Lo que escribes tú o ya estaba publicado se conserva: noticias, ícono y los mundos de antes.
        if carpeta_pack.exists():
            icono = nuevo.get("icono")
            for nombre in ("news.json", icono):
                if nombre and (carpeta_pack / nombre).is_file():
                    shutil.copy2(carpeta_pack / nombre, temporal / nombre)
            if (carpeta_pack / "mundos").is_dir() and resultado.mundo_zip is None:
                shutil.copytree(carpeta_pack / "mundos", temporal / "mundos")
        if resultado.mundo_zip is not None:
            (temporal / "mundos").mkdir(exist_ok=True)
            (temporal / "mundos" / f"{resultado.mundo_nombre}.zip").write_bytes(resultado.mundo_zip)

        if carpeta_pack.exists():
            shutil.rmtree(carpeta_pack)
        temporal.rename(carpeta_pack)
    except BaseException:
        shutil.rmtree(temporal, ignore_errors=True)
        raise

    actualizar_indice_general(indice_json, nuevo)
    if codigo_nuevo:
        guardar_codigo(raiz / "tools" / "codigos.txt", nuevo["id"], codigo_nuevo)


def actualizar_indice_general(indice_json: Path, fdz: dict):
    entradas = []
    if indice_json.exists():
        entradas = json.loads(indice_json.read_text(encoding="utf-8")).get("packs", [])
    entradas = [e for e in entradas if e.get("id") != fdz["id"]]
    if fdz.get("oculto"):
        # Un pack oculto solo deja en el índice su id y el hash de su código; el resto está dentro de su carpeta.
        entradas.append({"id": fdz["id"], "oculto": True, "codigo-hash": fdz["codigo-hash"]})
    else:
        entrada = {"id": fdz["id"], "nombre": fdz["nombre"], "descripcion": fdz.get("descripcion", ""), "icono": fdz.get("icono", ""),
                   "version": fdz["version"], "minecraft": fdz["minecraft"], "loader": fdz["loader"],
                   "actualizado": fdz["actualizado"], "notas": fdz.get("notas", "")}
        entradas.append(entrada)
    entradas.sort(key=lambda e: e["id"])
    indice_json.write_text(json.dumps({"formato": FORMATO, "packs": entradas}, indent=2, ensure_ascii=False) + "\n",
                           encoding="utf-8", newline="\n")


def guardar_codigo(archivo: Path, id_pack: str, codigo: str):
    """Los códigos se guardan solo en tu PC (tools/codigos.txt está en .gitignore): en el repo solo va su hash."""
    archivo.parent.mkdir(parents=True, exist_ok=True)
    with archivo.open("a", encoding="utf-8") as f:
        f.write(f"{date.today().isoformat()}  {id_pack}  {codigo}\n")


def cargar_env(archivo: Path) -> dict:
    valores = {}
    if archivo.exists():
        for linea in archivo.read_text(encoding="utf-8").splitlines():
            if "=" in linea and not linea.lstrip().startswith("#"):
                clave, _, valor = linea.partition("=")
                valores[clave.strip()] = valor.strip().strip('"').strip("'")
    return valores


# --------------------------------------------------------------------------- línea de comandos

def mostrar_informe(informe: dict):
    def lista(titulo, items, limite=40):
        if not items:
            return
        print(f"\n{titulo} ({len(items)}):")
        for item in items[:limite]:
            print(f"  - {item}")
        if len(items) > limite:
            print(f"  ... y {len(items) - limite} más")

    print(f"\n=== {informe['pack']} {informe['version']} " + ("(SIMULACIÓN: no se escribió nada)" if not informe.get("escrito") else "") + " ===")
    print(f"Mods: {informe['mods_modrinth']} de Modrinth, {informe['mods_curseforge']} de CurseForge (solo su enlace), "
          f"{len(informe['mods_propios'])} propios (el archivo va en el repo).")
    lista("Mods agregados", informe["mods_agregados"])
    lista("Mods quitados", informe["mods_quitados"])
    lista("Archivos nuevos", informe["archivos_agregados"])
    lista("Archivos que cambiaron", informe["archivos_cambiados"])
    lista("Archivos quitados", informe["archivos_quitados"])
    lista("Mods propios (van en el repo)", [f"{r}  {tamano_legible(t)}" for r, t in informe["mods_propios"]])
    lista("Mods solo de servidor (no se instalan en el cliente)", informe["omitidos_servidor"])
    lista("Mods desactivados en Prism (no van en el pack)", informe["omitidos_desactivados"])
    if informe.get("mundo"):
        print(f"\nMundo: {informe['mundo']}")
    for aviso in informe["avisos"]:
        print(f"AVISO: {aviso}")
    print(f"\nPeso de lo que se sube al repo (sin contar los mods por enlace): {tamano_legible(informe['tamano_nuevo'])}")
    if informe.get("codigo"):
        print("\n" + "=" * 60)
        print(f"CÓDIGO DE ACCESO de {informe['pack']}: {informe['codigo']}")
        print("Dáselo a los jugadores que quieras. Solo se muestra esta vez: el repo guarda únicamente su hash.")
        if informe.get("escrito"):
            print("También quedó anotado en tools/codigos.txt (solo en tu PC, no se sube).")
        print("=" * 60)
    if informe.get("escrito"):
        print("\nListo. Revisa los cambios en GitHub Desktop y haz Push.")


def mostrar_bloqueados(bloqueados: list):
    print("\nNo se publicó nada: hay mods de CurseForge que no permiten descargarlos desde otros programas.", file=sys.stderr)
    for b in bloqueados:
        print(f"  - {b['archivo']}  (proyecto {b['proyecto']}: {b['pagina']})", file=sys.stderr)
    print("\nQuita o reemplaza esos mods en Prism (busca una alternativa en Modrinth), vuelve a exportar y ejecuta el comando otra vez.",
          file=sys.stderr)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Publica un modpack exportado desde Prism (.mrpack) en el repo de modpacks de FDZ.")
    parser.add_argument("mrpack", help="el .mrpack exportado desde Prism")
    parser.add_argument("--pack", required=True, help="id del pack (minúsculas, números y guiones), por ejemplo keo-1211")
    version = parser.add_mutually_exclusive_group()
    version.add_argument("--version", help="versión nueva del pack, por ejemplo 1.5.0")
    version.add_argument("--subir", choices=["patch", "minor", "major"], help="sube la versión actual del pack")
    parser.add_argument("--notas", default="", help="novedades de esta versión (se muestran a los jugadores)")
    parser.add_argument("--mundo", help="carpeta de un mundo de saves/ para incluir en el pack")
    parser.add_argument("--ocultar", action="store_true", help="el pack queda oculto; se genera un código de acceso")
    parser.add_argument("--nuevo-codigo", action="store_true", help="en un pack oculto, genera un código nuevo")
    parser.add_argument("--simular", action="store_true", help="muestra el informe sin escribir nada")
    args = parser.parse_args(argv)
    for flujo in (sys.stdout, sys.stderr):  # que los acentos salgan bien en cualquier consola de Windows
        if hasattr(flujo, "reconfigure"):
            flujo.reconfigure(encoding="utf-8", errors="replace")
    try:
        informe = publicar(args)
    except ModsBloqueados as error:
        mostrar_bloqueados(error.bloqueados)
        return 2
    except Fallo as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1
    mostrar_informe(informe)
    return 0


if __name__ == "__main__":
    sys.exit(main())
