"""Pruebas del comando de publicar. Se corren con:   py -m unittest tools/test_publicar.py -v
No usan internet: Modrinth y CurseForge se reemplazan por respuestas de mentira."""
import io
import json
import sys
import tempfile
import tomllib
import unittest
import zipfile
from argparse import Namespace
from datetime import date
from hashlib import sha256, sha512
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import publicar  # noqa: E402

HASH_MODRINTH = "a" * 128


def jar(contenido: str) -> bytes:
    return contenido.encode()


def hacer_mrpack(ruta: Path, jars: dict | None = None, extra: dict | None = None, dependencias: dict | None = None):
    """Un .mrpack parecido al de Prism: dos mods en files[] (uno solo de servidor), jars en overrides/mods y mucha basura."""
    indice = {
        "formatVersion": 1, "game": "minecraft", "name": "Pack de prueba", "versionId": "1.0.0",
        "dependencies": dependencias or {"minecraft": "1.21.1", "neoforge": "21.1.266"},
        "files": [
            {"path": "mods/accents-1.0.jar", "hashes": {"sha1": "1" * 40, "sha512": HASH_MODRINTH},
             "downloads": ["https://cdn.modrinth.com/data/x/versions/y/accents-1.0.jar"], "env": {"client": "required", "server": "required"}},
            {"path": "mods/abridged.jar", "hashes": {"sha1": "2" * 40, "sha512": "b" * 128},
             "downloads": ["https://cdn.modrinth.com/data/x/versions/y/abridged.jar"], "env": {"client": "unsupported", "server": "required"}},
            # Prism exporta así un mod desactivado (.jar.disabled)
            {"path": "mods/ambientsounds.jar", "hashes": {"sha1": "3" * 40, "sha512": "c" * 128},
             "downloads": ["https://cdn.modrinth.com/data/x/versions/y/ambientsounds.jar"], "env": {"client": "optional", "server": "unsupported"}},
        ],
    }
    archivos = {
        "overrides/config/a.toml": "valor = 1\n",
        "overrides/config/tanshugetrees/dev/generado.bin": "x" * 100,
        "overrides/config/xaero/minimap.txt": "mapa",
        "overrides/defaultconfigs/d.toml": "d",
        "overrides/kubejs/script.js": "// js",
        "overrides/options.txt": "ao:true\n",
        "overrides/diorama/singleplayer-1/seen.bin": "basura",
        "overrides/_borrar_mods/viejo.jar": "basura",
        "overrides/saves/Mundo/level.dat": "partida del jugador",
        "overrides/servers.dat": "servidores del jugador",
        "overrides/logs/latest.log": "log",
    }
    archivos.update(extra or {})
    for nombre, datos in (jars or {}).items():
        archivos[f"overrides/mods/{nombre}"] = datos
    with zipfile.ZipFile(ruta, "w") as z:
        z.writestr("modrinth.index.json", json.dumps(indice))
        for nombre, datos in archivos.items():
            z.writestr(nombre, datos)


def args_(mrpack, **kw):
    base = dict(mrpack=str(mrpack), pack="keo", version=None, subir=None, notas="", mundo=None, ocultar=False, nuevo_codigo=False,
                simular=False)
    base.update(kw)
    return Namespace(**base)


class Entorno:
    """Un repo de mentira en una carpeta temporal y servicios falsos de Modrinth y CurseForge."""

    def __init__(self, caso: unittest.TestCase):
        self.tmp = tempfile.TemporaryDirectory()
        caso.addCleanup(self.tmp.cleanup)
        self.raiz = Path(self.tmp.name) / "repo"
        (self.raiz / "tools").mkdir(parents=True)
        self.modrinth_conocidos = {}
        self.cf_conocidos = {}
        self.cf_pedidos = []

    def mrpack(self, **kw) -> Path:
        ruta = Path(self.tmp.name) / "pack.mrpack"
        hacer_mrpack(ruta, **kw)
        return ruta

    def modrinth(self, hashes):
        return {h: self.modrinth_conocidos[h] for h in hashes if h in self.modrinth_conocidos}

    def curseforge(self, huellas, clave):
        self.cf_pedidos.append(list(huellas))
        return {h: self.cf_conocidos[h] for h in huellas if h in self.cf_conocidos}

    def publicar(self, args):
        return publicar.publicar(args, modrinth=self.modrinth, curseforge=self.curseforge, raiz=self.raiz, hoy=date(2026, 11, 29))


class PruebasHuella(unittest.TestCase):
    def test_murmur2_igual_que_el_del_launcher(self):
        # Valores calculados con la implementación en C++ del launcher (libraries/murmur2).
        self.assertEqual(publicar.murmur2_curseforge(b""), 1540447798)
        self.assertEqual(publicar.murmur2_curseforge(b"a"), 626045324)
        self.assertEqual(publicar.murmur2_curseforge(b"abcde"), 3469237630)
        self.assertEqual(publicar.murmur2_curseforge(b"hola mundo\r\n con espacios"), 1614770017)
        self.assertEqual(publicar.murmur2_curseforge(bytes(range(256))), 2094645347)

    def test_murmur2_ignora_espacios_y_saltos(self):
        self.assertEqual(publicar.murmur2_curseforge(b"a b\tc\r\nd"), publicar.murmur2_curseforge(b"abcd"))


class PruebasUtilidades(unittest.TestCase):
    def test_rutas_seguras(self):
        for ok in ["options.txt", "mods/a.pw.toml", "config/xaero/min.txt"]:
            self.assertTrue(publicar.es_ruta_segura(ok), ok)
        for mal in ["", "../x", "/x", "C:/x", "a\\b", "a//b", "./x", "mods/con.jar", "mods/x.", "a/ "]:
            self.assertFalse(publicar.es_ruta_segura(mal), mal)

    def test_nombres_de_mundo(self):
        self.assertTrue(publicar.nombre_mundo_valido("Mi Mundo 1"))
        for mal in ["", "../x", "con", "mundo.", "mundo (respaldo)", ".oculto"]:
            self.assertFalse(publicar.nombre_mundo_valido(mal), mal)

    def test_globs(self):
        self.assertTrue(publicar.coincide("config/tanshugetrees/dev/a/b.bin", ["config/tanshugetrees/dev/**"]))
        self.assertTrue(publicar.coincide("config/x/cache/a.png", ["config/**/cache/**"]))
        self.assertTrue(publicar.coincide("OPTIONS.TXT", ["options.txt"]))
        self.assertFalse(publicar.coincide("config/a.toml", ["config/*/x"]))
        self.assertFalse(publicar.coincide("config/sub/a.toml", ["config/*.toml"]))  # '*' no cruza carpetas

    def test_subir_version(self):
        self.assertEqual(publicar.subir_version("1.2.3", "patch"), "1.2.4")
        self.assertEqual(publicar.subir_version("1.2.3", "minor"), "1.3.0")
        self.assertEqual(publicar.subir_version("1.2.3", "major"), "2.0.0")
        with self.assertRaises(publicar.Fallo):
            publicar.subir_version("beta", "patch")

    def test_slug(self):
        self.assertEqual(publicar.slug("L_Ender's Cataclysm 1.21.1-3.33.jar"), "l_ender-s-cataclysm-1.21.1-3.33")
        self.assertEqual(publicar.slug("###.jar"), "mod")


class PruebasPublicar(unittest.TestCase):
    def test_publica_un_pack_completo(self):
        e = Entorno(self)
        propio = jar("mi mod propio")
        en_modrinth = jar("un mod que esta en modrinth")
        en_curseforge = jar("un mod de curseforge")
        e.modrinth_conocidos[sha512(en_modrinth).hexdigest()] = {"url": "https://cdn.modrinth.com/data/z/versions/w/mod.jar", "nombre": "mod.jar"}
        e.cf_conocidos[publicar.murmur2_curseforge(en_curseforge)] = {
            "id": 555, "modId": 777, "fileFingerprint": publicar.murmur2_curseforge(en_curseforge),
            "downloadUrl": "https://edge.forgecdn.net/files/555/0/cf-mod.jar"}
        mrpack = e.mrpack(jars={"propio.jar": propio, "enmodrinth.jar": en_modrinth, "cf-mod.jar": en_curseforge})
        publicar_args = args_(mrpack, version="1.0.0", notas="Primera versión")
        import os
        os.environ["CURSEFORGE_API_KEY"] = "clave-de-prueba"
        self.addCleanup(os.environ.pop, "CURSEFORGE_API_KEY", None)

        informe = e.publicar(publicar_args)
        pack = e.raiz / "packs" / "keo"

        # --- index.toml y pack.toml se leen con el mismo formato que el launcher y son coherentes
        index_texto = (pack / "index.toml").read_text(encoding="utf-8")
        index = tomllib.loads(index_texto)
        entradas = {f["file"]: f for f in index["files"]}
        pack_toml = tomllib.loads((pack / "pack.toml").read_text(encoding="utf-8"))
        self.assertEqual(pack_toml["index"]["hash"], sha256(index_texto.encode()).hexdigest())
        self.assertEqual(pack_toml["version"], "1.0.0")
        self.assertEqual(pack_toml["versions"], {"minecraft": "1.21.1", "neoforge": "21.1.266"})
        for f in index["files"]:  # cada archivo listado existe y su hash coincide
            self.assertEqual(sha256((pack / f["file"]).read_bytes()).hexdigest(), f["hash"], f["file"])

        # --- lo que entra y lo que no (lista blanca)
        for ok in ["config/a.toml", "config/xaero/minimap.txt", "defaultconfigs/d.toml", "kubejs/script.js", "options.txt"]:
            self.assertIn(ok, entradas, ok)
        for no in ["diorama/singleplayer-1/seen.bin", "_borrar_mods/viejo.jar", "saves/Mundo/level.dat", "servers.dat", "logs/latest.log"]:
            self.assertNotIn(no, entradas, no)
        self.assertTrue(entradas["options.txt"].get("preserve"))  # "solo la primera vez"
        self.assertFalse(entradas["config/a.toml"].get("preserve", False))
        # los mods propios siempre quedan como en el pack; las configs respetan los cambios del jugador
        self.assertTrue(entradas["mods/propio.jar"].get("force"))
        self.assertFalse(entradas["config/a.toml"].get("force", False))
        self.assertFalse(entradas["options.txt"].get("force", False))

        # --- mods: Modrinth y CurseForge solo como enlace; el propio como archivo; el de solo servidor no va
        self.assertEqual(informe["mods_modrinth"], 2)  # accents (de files[]) + el resuelto por hash
        self.assertEqual(informe["mods_curseforge"], 1)
        self.assertEqual([r for r, _ in informe["mods_propios"]], ["mods/propio.jar"])
        self.assertTrue((pack / "mods" / "propio.jar").exists())
        self.assertFalse((pack / "mods" / "cf-mod.jar").exists())  # NUNCA se sube un jar de CurseForge
        self.assertFalse((pack / "mods" / "enmodrinth.jar").exists())
        self.assertEqual(informe["omitidos_servidor"], ["mods/abridged.jar"])
        self.assertEqual(informe["omitidos_desactivados"], ["mods/ambientsounds.jar"])
        self.assertFalse(any("ambientsounds" in f["file"] for f in index["files"]))
        metafiles = [f for f in index["files"] if f.get("metafile")]
        self.assertEqual(len(metafiles), 3)
        cf = next(tomllib.loads((pack / f["file"]).read_text(encoding="utf-8")) for f in metafiles if "cf-mod" in f["file"])
        self.assertEqual(cf["download"]["url"], "https://edge.forgecdn.net/files/555/0/cf-mod.jar")
        self.assertEqual(cf["download"]["hash"], sha512(en_curseforge).hexdigest())
        self.assertEqual(cf["update"]["curseforge"], {"file-id": 555, "project-id": 777})
        self.assertEqual(cf["filename"], "cf-mod.jar")

        # --- fdz.json e index.json
        fdz = json.loads((pack / "fdz.json").read_text(encoding="utf-8"))
        self.assertEqual((fdz["version"], fdz["minecraft"], fdz["loader"]), ("1.0.0", "1.21.1", {"tipo": "neoforge", "version": "21.1.266"}))
        self.assertEqual((fdz["notas"], fdz["actualizado"]), ("Primera versión", "2026-11-29"))
        general = json.loads((e.raiz / "index.json").read_text(encoding="utf-8"))
        self.assertEqual(general["formato"], 1)
        self.assertEqual([p["id"] for p in general["packs"]], ["keo"])
        self.assertEqual(general["packs"][0]["version"], "1.0.0")
        self.assertEqual(general["packs"][0]["notas"], "Primera versión")

    def test_un_mod_bloqueado_detiene_todo_y_no_escribe_nada(self):
        e = Entorno(self)
        bloqueado = jar("mod que no permite terceros")
        e.cf_conocidos[publicar.murmur2_curseforge(bloqueado)] = {
            "id": 1, "modId": 4242, "fileFingerprint": publicar.murmur2_curseforge(bloqueado), "downloadUrl": None}
        import os
        os.environ["CURSEFORGE_API_KEY"] = "x"
        self.addCleanup(os.environ.pop, "CURSEFORGE_API_KEY", None)
        with self.assertRaises(publicar.ModsBloqueados) as ctx:
            e.publicar(args_(e.mrpack(jars={"bloqueado.jar": bloqueado}), version="1.0.0"))
        self.assertEqual(ctx.exception.bloqueados[0]["archivo"], "bloqueado.jar")
        self.assertIn("4242", ctx.exception.bloqueados[0]["pagina"])
        self.assertFalse((e.raiz / "packs").exists() and any((e.raiz / "packs").iterdir()))
        self.assertFalse((e.raiz / "index.json").exists())

    def test_sin_clave_de_curseforge_no_adivina(self):
        e = Entorno(self)
        import os
        os.environ.pop("CURSEFORGE_API_KEY", None)
        with self.assertRaises(publicar.Fallo) as ctx:
            e.publicar(args_(e.mrpack(jars={"raro.jar": jar("no se de donde es")}), version="1.0.0"))
        self.assertIn("CURSEFORGE_API_KEY", str(ctx.exception))
        self.assertEqual(e.cf_pedidos, [])

    def test_simular_no_escribe_nada(self):
        e = Entorno(self)
        informe = e.publicar(args_(e.mrpack(), version="1.0.0", simular=True))
        self.assertFalse(informe["escrito"])
        self.assertFalse((e.raiz / "packs").exists())
        self.assertFalse((e.raiz / "index.json").exists())

    def test_versiones(self):
        e = Entorno(self)
        mrpack = e.mrpack()
        with self.assertRaises(publicar.Fallo):
            e.publicar(args_(mrpack))  # sin --version ni --subir
        e.publicar(args_(mrpack, version="1.0.0"))
        with self.assertRaises(publicar.Fallo):
            e.publicar(args_(mrpack, version="1.0.0"))  # la misma versión otra vez
        e.publicar(args_(mrpack, subir="minor"))
        fdz = json.loads((e.raiz / "packs" / "keo" / "fdz.json").read_text(encoding="utf-8"))
        self.assertEqual(fdz["version"], "1.1.0")
        with self.assertRaises(publicar.Fallo):
            e.publicar(args_(mrpack, version="uno"))

    def test_conserva_lo_que_editas_a_mano_y_actualiza_el_servidor(self):
        e = Entorno(self)
        mrpack = e.mrpack()
        e.publicar(args_(mrpack, version="1.0.0"))
        ruta = e.raiz / "packs" / "keo" / "fdz.json"
        fdz = json.loads(ruta.read_text(encoding="utf-8"))
        fdz.update({"descripcion": "Mi descripción", "ram-minima-mb": 8192, "excluir": ["config/xaero/**"],
                    "servidor": {"nombre": "Mi servidor", "direccion": "1.2.3.4", "direcciones-anteriores": []}})
        ruta.write_text(json.dumps(fdz), encoding="utf-8")
        (e.raiz / "packs" / "keo" / "news.json").write_text('{"formato":1,"noticias":[]}', encoding="utf-8")
        (e.raiz / "packs" / "keo" / "icon.png").write_bytes(b"png")

        e.publicar(args_(mrpack, version="1.1.0"))
        # el servidor cambia de dirección: la vieja pasa a "direcciones-anteriores"
        fdz = json.loads(ruta.read_text(encoding="utf-8"))
        fdz["servidor"]["direccion"] = "play.fdz.example"
        ruta.write_text(json.dumps(fdz), encoding="utf-8")
        e.publicar(args_(mrpack, version="1.2.0"))

        pack = e.raiz / "packs" / "keo"
        fdz = json.loads(ruta.read_text(encoding="utf-8"))
        self.assertEqual((fdz["descripcion"], fdz["ram-minima-mb"]), ("Mi descripción", 8192))
        self.assertEqual(fdz["servidor"]["direcciones-anteriores"], ["1.2.3.4"])
        self.assertEqual(fdz["servidor"]["direccion"], "play.fdz.example")
        self.assertTrue((pack / "news.json").exists() and (pack / "icon.png").exists())  # se conservan
        self.assertFalse((pack / "config" / "xaero" / "minimap.txt").exists())  # "excluir" se aplica
        self.assertTrue((pack / "config" / "a.toml").exists())

    def test_forzar_marca_los_archivos_que_el_jugador_no_puede_cambiar(self):
        e = Entorno(self)
        mrpack = e.mrpack()
        e.publicar(args_(mrpack, version="1.0.0"))
        ruta = e.raiz / "packs" / "keo" / "fdz.json"
        fdz = json.loads(ruta.read_text(encoding="utf-8"))
        fdz["forzar"] = ["kubejs/**", "options.txt"]
        ruta.write_text(json.dumps(fdz), encoding="utf-8")

        informe = e.publicar(args_(mrpack, version="1.1.0"))
        index = tomllib.loads((e.raiz / "packs" / "keo" / "index.toml").read_text(encoding="utf-8"))
        entradas = {f["file"]: f for f in index["files"]}
        self.assertTrue(entradas["kubejs/script.js"].get("force"))
        self.assertFalse(entradas["config/a.toml"].get("force", False))
        # options.txt también está en "primera-vez": gana "primera-vez" y se avisa
        self.assertTrue(entradas["options.txt"].get("preserve"))
        self.assertFalse(entradas["options.txt"].get("force", False))
        self.assertTrue(any("options.txt" in a for a in informe["avisos"]))

    def test_ram_recomendada(self):
        e = Entorno(self)
        mrpack = e.mrpack()
        e.publicar(args_(mrpack, version="1.0.0"))
        ruta = e.raiz / "packs" / "keo" / "fdz.json"
        fdz = json.loads(ruta.read_text(encoding="utf-8"))

        fdz.update({"ram-minima-mb": 4096, "ram-recomendada-mb": 8192})
        ruta.write_text(json.dumps(fdz), encoding="utf-8")
        e.publicar(args_(mrpack, version="1.1.0"))
        self.assertEqual(json.loads(ruta.read_text(encoding="utf-8"))["ram-recomendada-mb"], 8192)

        for malo in (2048, "8192", -1, True):  # menor que la mínima, texto, negativa, booleano
            fdz["ram-recomendada-mb"] = malo
            ruta.write_text(json.dumps(fdz), encoding="utf-8")
            with self.assertRaises(publicar.Fallo, msg=repr(malo)):
                e.publicar(args_(mrpack, version="1.2.0"))

    def test_informe_de_cambios(self):
        e = Entorno(self)
        e.publicar(args_(e.mrpack(), version="1.0.0"))
        e.modrinth_conocidos.clear()
        informe = e.publicar(args_(e.mrpack(extra={"overrides/config/a.toml": "valor = 2\n", "overrides/config/nuevo.toml": "n"}),
                                   version="1.1.0"))
        self.assertEqual(informe["archivos_cambiados"], ["config/a.toml"])
        self.assertEqual(informe["archivos_agregados"], ["config/nuevo.toml"])
        self.assertEqual(informe["mods_agregados"], [])
        self.assertFalse(informe["primera_publicacion"])

    def test_pack_oculto_genera_un_codigo_y_solo_deja_su_hash(self):
        e = Entorno(self)
        mrpack = e.mrpack()
        informe = e.publicar(args_(mrpack, version="1.0.0", ocultar=True))
        codigo = informe["codigo"]
        self.assertRegex(codigo, r"^[a-z2-9]{4}(-[a-z2-9]{4}){3}$")
        general = json.loads((e.raiz / "index.json").read_text(encoding="utf-8"))
        entrada = general["packs"][0]
        # en el índice público no hay nombre, versión ni nada más que el id y el hash del código
        self.assertEqual(set(entrada), {"id", "oculto", "codigo-hash"})
        self.assertEqual(entrada["codigo-hash"], publicar.hash_codigo(codigo))
        self.assertEqual(publicar.hash_codigo(" " + codigo.upper() + " "), entrada["codigo-hash"])  # como lo escribe el jugador
        self.assertNotIn(codigo, (e.raiz / "packs" / "keo" / "fdz.json").read_text(encoding="utf-8"))  # el código no se guarda en el repo
        self.assertIn(codigo, (e.raiz / "tools" / "codigos.txt").read_text(encoding="utf-8"))  # solo en tu PC

        # otra versión: el código se conserva; con --nuevo-codigo cambia
        self.assertIsNone(e.publicar(args_(mrpack, version="1.1.0"))["codigo"])
        otro = e.publicar(args_(mrpack, version="1.2.0", nuevo_codigo=True))["codigo"]
        self.assertNotEqual(otro, codigo)

    def test_mundo(self):
        e = Entorno(self)
        mundo = Path(e.tmp.name) / "saves" / "Mi Mundo"
        (mundo / "region").mkdir(parents=True)
        (mundo / "level.dat").write_bytes(b"nivel")
        (mundo / "region" / "r.0.0.mca").write_bytes(b"region")
        (mundo / "session.lock").write_bytes(b"lock")

        mrpack = e.mrpack()
        informe = e.publicar(args_(mrpack, version="1.0.0", mundo=str(mundo)))
        self.assertEqual(informe["mundo"], "Mi Mundo")
        pack = e.raiz / "packs" / "keo"
        zip_ruta = pack / "mundos" / "Mi Mundo.zip"
        with zipfile.ZipFile(zip_ruta) as z:
            self.assertEqual(sorted(z.namelist()), ["level.dat", "region/r.0.0.mca"])  # level.dat en la raíz, sin session.lock
        fdz = json.loads((pack / "fdz.json").read_text(encoding="utf-8"))
        self.assertEqual(fdz["mundos"]["politica"], "primera-vez")
        self.assertEqual(fdz["mundos"]["archivos"], [{"nombre": "Mi Mundo", "archivo": "mundos/Mi Mundo.zip",
                                                      "sha256": sha256(zip_ruta.read_bytes()).hexdigest()}])
        self.assertNotIn("mundos/Mi Mundo.zip", [f["file"] for f in tomllib.loads((pack / "index.toml").read_text(encoding="utf-8"))["files"]])

        # sin --mundo en la siguiente versión, el mundo se conserva igual (mismo hash: no se reemplaza a los jugadores)
        antes = sha256(zip_ruta.read_bytes()).hexdigest()
        e.publicar(args_(mrpack, version="1.1.0"))
        self.assertEqual(sha256(zip_ruta.read_bytes()).hexdigest(), antes)
        # y el mismo mundo comprimido otra vez da el mismo hash (el .zip es determinista)
        self.assertEqual(publicar.comprimir_mundo(mundo)[1], publicar.comprimir_mundo(mundo)[1])

    def test_mundo_invalido(self):
        e = Entorno(self)
        vacio = Path(e.tmp.name) / "no-es-un-mundo"
        vacio.mkdir()
        with self.assertRaises(publicar.Fallo):
            e.publicar(args_(e.mrpack(), version="1.0.0", mundo=str(vacio)))

    def test_mrpack_invalido(self):
        e = Entorno(self)
        malo = Path(e.tmp.name) / "malo.mrpack"
        malo.write_text("esto no es un zip")
        with self.assertRaises(publicar.Fallo):
            e.publicar(args_(malo, version="1.0.0"))
        # dos loaders
        with self.assertRaises(publicar.Fallo):
            e.publicar(args_(e.mrpack(dependencias={"minecraft": "1.21.1", "neoforge": "1", "fabric-loader": "2"}), version="1.0.0"))
        # una ruta que se sale de la carpeta del juego
        mrpack = Path(e.tmp.name) / "trampa.mrpack"
        with zipfile.ZipFile(mrpack, "w") as z:
            z.writestr("modrinth.index.json", json.dumps({
                "formatVersion": 1, "game": "minecraft", "dependencies": {"minecraft": "1.21.1", "fabric-loader": "0.16"},
                "files": [{"path": "../../fuera.jar", "hashes": {"sha512": "a" * 128}, "downloads": ["https://cdn.modrinth.com/x.jar"]}]}))
        with self.assertRaises(publicar.Fallo):
            e.publicar(args_(mrpack, version="1.0.0"))

    def test_archivo_demasiado_grande_para_github(self):
        e = Entorno(self)
        original = publicar.LIMITE_GITHUB
        publicar.LIMITE_GITHUB = 50
        self.addCleanup(setattr, publicar, "LIMITE_GITHUB", original)
        with self.assertRaises(publicar.Fallo) as ctx:
            e.publicar(args_(e.mrpack(extra={"overrides/config/enorme.bin": "x" * 200}), version="1.0.0"))
        self.assertIn("enorme.bin", str(ctx.exception))

    def test_el_resultado_lo_entiende_el_formato_del_launcher(self):
        """Comprobaciones de lo que el launcher exige al leer (FdzPackFormat): hashes, rutas, https y fdz.json."""
        e = Entorno(self)
        e.publicar(args_(e.mrpack(), version="1.0.0"))
        pack = e.raiz / "packs" / "keo"
        index = tomllib.loads((pack / "index.toml").read_text(encoding="utf-8"))
        self.assertEqual(index["hash-format"], "sha256")
        for f in index["files"]:
            self.assertTrue(publicar.es_ruta_segura(f["file"]), f["file"])
            self.assertRegex(f["hash"], r"^[0-9a-f]{64}$")
            if f.get("metafile"):
                mod = tomllib.loads((pack / f["file"]).read_text(encoding="utf-8"))
                self.assertTrue(mod["download"]["url"].startswith("https://"))
                self.assertRegex(mod["download"]["hash"], r"^[0-9a-f]{128}$")
                self.assertEqual(mod["download"]["hash-format"], "sha512")
                self.assertNotIn("/", mod["filename"])
        fdz = json.loads((pack / "fdz.json").read_text(encoding="utf-8"))
        for clave in ("formato", "id", "nombre", "version", "minecraft", "loader"):
            self.assertIn(clave, fdz)
        self.assertEqual(fdz["formato"], 1)

    def test_sin_icono_en_la_carpeta_no_se_publica_un_icono_que_no_existe(self):
        """El launcher pide el ícono que dice fdz.json/index.json: si el archivo no está, recibiría un 404."""
        e = Entorno(self)
        informe = e.publicar(args_(e.mrpack(), version="1.0.0"))
        pack = e.raiz / "packs" / "keo"
        self.assertFalse((pack / "icon.png").exists())
        self.assertEqual(json.loads((pack / "fdz.json").read_text(encoding="utf-8"))["icono"], "")
        self.assertEqual(json.loads((e.raiz / "index.json").read_text(encoding="utf-8"))["packs"][0]["icono"], "")
        self.assertTrue(any("icon.png" in a for a in informe["avisos"]), informe["avisos"])

        # Con el icon.png puesto a mano, la versión siguiente lo publica aunque "icono" haya quedado vacío.
        (pack / "icon.png").write_bytes(b"\x89PNG imagen")
        informe = e.publicar(args_(e.mrpack(), subir="patch"))
        self.assertEqual((pack / "icon.png").read_bytes(), b"\x89PNG imagen")
        self.assertEqual(json.loads((pack / "fdz.json").read_text(encoding="utf-8"))["icono"], "icon.png")
        self.assertEqual(json.loads((e.raiz / "index.json").read_text(encoding="utf-8"))["packs"][0]["icono"], "icon.png")
        self.assertFalse(any("ícono" in a for a in informe["avisos"]), informe["avisos"])

    def test_un_icono_con_otro_nombre_que_falta_avisa_y_no_se_publica(self):
        e = Entorno(self)
        pack = e.raiz / "packs" / "keo"
        pack.mkdir(parents=True)
        fdz = publicar.plantilla_fdz("keo", "KEO")
        fdz["icono"] = "logo.png"
        (pack / "fdz.json").write_text(json.dumps(fdz), encoding="utf-8")
        informe = e.publicar(args_(e.mrpack(), version="1.0.0"))
        self.assertEqual(json.loads((pack / "fdz.json").read_text(encoding="utf-8"))["icono"], "")
        self.assertTrue(any("logo.png" in a for a in informe["avisos"]), informe["avisos"])


if __name__ == "__main__":
    unittest.main()
