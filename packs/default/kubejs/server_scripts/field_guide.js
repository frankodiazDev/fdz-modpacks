// Field Guide: comando /guia y misiones por porcentaje.
// - /guia                          -> porcentaje total y por categoría, y el próximo hito
// - /guia faltan <categoría> [pág] -> entradas que te faltan en esa categoría
// - Al descubrir una entrada (y al entrar al servidor) completa las misiones de la columna "Field Guide"
//   del capítulo "Misiones" cuyo hito ya alcanzaste. Usan una tarea "custom": solo las completa este script.
//   La primera de la columna (Catalejo) es una tarea de ítem normal y no pasa por aquí.
// El porcentaje es por jugador: entradas descubiertas / entradas totales, sumando todas las categorías.

const FG_HITOS = [
  { quest: '3A802357AB41A391', mob: true, nombre: '#1 (primer mob analizado)' },
  { quest: '0C512703103BF119', porcentaje: 5 },
  { quest: '260C8402E7C37E3A', porcentaje: 10 },
  { quest: '4F0DC23029F9B760', porcentaje: 25 },
  { quest: '3C3329DFC5210B5E', porcentaje: 50 },
  { quest: '155AACEE85F077DF', porcentaje: 75 },
  { quest: '7E83C7472EC006A4', porcentaje: 90 },
  { quest: '132E4529516E117C', porcentaje: 99 },
  { quest: '27F381AD55B6904E', porcentaje: 100 }
]
const FG_COMANDO = 'guia' // /guia y /guia faltan <categoría>
const FG_CATEGORIAS_MOBS = ['animals', 'monsters', 'bosses'] // cuentan para los hitos con mob: true
const FG_POR_PAGINA = 12

// Nombre para escribir en el comando -> ruta de la categoría de Field Guide
const FG_ALIAS = { plantas: 'plants', animales: 'animals', monstruos: 'monsters', jefes: 'bosses' }

const FgRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const FgStringArg = Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType')
const FgIntArg = Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType')
const FgCommands = Java.loadClass('net.minecraft.commands.Commands')
const FgResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
const FgServerQuestFile = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile')
const FgTeamData = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData')

function fgAlias(ruta) {
  for (let k in FG_ALIAS) if (FG_ALIAS[k] === ruta) return k
  return ruta
}

// Categorías con entradas, en el orden del libro: [{ id, ruta, alias, clave, entradas: [ResourceLocation] }]
// Se guarda la clave de traducción y no un componente: un componente reutilizado puede terminar dentro de su
// propio hover, y el servidor desconecta al jugador con StackOverflowError al enviarlo.
function fgCategorias() {
  let manager = FieldGuide.getManager()
  let lista = []
  manager.getCategories().values().forEach(cat => {
    let entradas = []
    manager.getEntryIdsForCategory(cat.getId()).forEach(id => entradas.push(id))
    if (entradas.length === 0) return
    let ruta = String(cat.getId().getPath())
    lista.push({ id: cat.getId(), ruta: ruta, alias: fgAlias(ruta), orden: cat.getSortIndex(),
      clave: String(cat.getTranslationKey()), entradas: entradas })
  })
  lista.sort((a, b) => a.orden - b.orden)
  return lista
}

// Progreso del jugador: { total, descubiertas, categorias: [{ ...categoría, descubiertas, faltan: [ResourceLocation] }] }
function fgProgreso(player) {
  let prog = FieldGuide.getProgress(player)
  if (!prog) return null
  let res = { total: 0, descubiertas: 0, categorias: [] }
  fgCategorias().forEach(cat => {
    let faltan = cat.entradas.filter(id => !prog.isUnlocked(String(id)))
    cat.descubiertas = cat.entradas.length - faltan.length
    cat.faltan = faltan
    res.total += cat.entradas.length
    res.descubiertas += cat.descubiertas
    res.categorias.push(cat)
  })
  return res
}

function fgPct(n, total) {
  return total > 0 ? Math.floor(n * 100 / total) : 0
}

function fgHitoAlcanzado(hito, p) {
  if (p.total <= 0) return false
  if (hito.mob) return p.categorias.some(c => FG_CATEGORIAS_MOBS.indexOf(c.ruta) >= 0 && c.descubiertas > 0)
  return p.descubiertas * 100 >= hito.porcentaje * p.total
}

function fgTextoHito(hito) {
  return hito.mob ? hito.nombre : hito.porcentaje + '%'
}

// Los ids de Field Guide pueden venir como "mod:cosa" o con el tipo delante: "block:mod/cosa", "entity:mod/cosa".
// Devuelve el id real del juego ("mod:cosa"), el tipo si venía, y su namespace.
const FG_TIPOS = ['block', 'item', 'entity', 'entity_type', 'fluid']
function fgIdReal(id) {
  let s = String(id)
  let i = s.indexOf(':')
  let ns = s.substring(0, i)
  let path = s.substring(i + 1)
  if (FG_TIPOS.indexOf(ns) >= 0 && path.indexOf('/') > 0) {
    let j = path.indexOf('/')
    return { tipo: ns, id: path.substring(0, j) + ':' + path.substring(j + 1), ns: path.substring(0, j) }
  }
  return { tipo: null, id: s, ns: ns }
}

// Clave de traducción de una entrada (mob, planta o ítem), o null si no se encuentra.
// Devuelve un texto (no un componente) para que cada mensaje cree sus propios componentes.
function fgClaveEntrada(id) {
  let candidatos = []
  let entrada = FieldGuide.getManager().getResolvedEntry(id)
  if (entrada && entrada.displayId()) candidatos.push(fgIdReal(entrada.displayId()))
  candidatos.push(fgIdReal(id))
  for (let i = 0; i < candidatos.length; i++) {
    let c = candidatos[i]
    let rl = FgResourceLocation.tryParse(c.id)
    if (!rl) continue
    if (c.tipo !== 'block' && c.tipo !== 'item' && FgRegistries.ENTITY_TYPE.containsKey(rl)) return String(FgRegistries.ENTITY_TYPE.get(rl).getDescriptionId())
    if (c.tipo !== 'item' && c.tipo !== 'entity' && FgRegistries.BLOCK.containsKey(rl)) return String(FgRegistries.BLOCK.get(rl).getDescriptionId())
    if (c.tipo !== 'entity' && FgRegistries.ITEM.containsKey(rl)) return String(FgRegistries.ITEM.get(rl).getDescriptionId())
  }
  return null
}

// Componente nuevo con el nombre de la entrada (nunca se reutiliza uno ya enviado).
function fgTextoNombre(f) {
  return f.clave ? Text.translatable(f.clave) : Text.of(f.id)
}

// Nombre visible del mod a partir del namespace del id (minecraft -> Minecraft, mowziesmobs -> Mowzie's Mobs).
let fgModsCache = {}
function fgNombreMod(ns) {
  ns = String(ns)
  if (fgModsCache[ns]) return fgModsCache[ns]
  let nombre = ns
  try {
    if (Platform.isLoaded(ns)) nombre = String(Platform.getInfo(ns).getName())
  } catch (e) { }
  fgModsCache[ns] = nombre
  return nombre
}

// ¿La misión (id en hexadecimal) ya está completa para el equipo del jugador? Se pregunta a FTB Quests en vez de
// guardar una marca propia, así un reinicio de misiones (/ftbquests change_progress ... reset) se respeta.
// Se compara el id como texto: pasarlo como número lo redondearía (los ids de 64 bits no caben en un número de JS).
// Devuelve 'completa', 'bloqueada' (la anterior no está hecha) o 'abierta'. Las bloqueadas no se completan: como se
// revisa cada 5 segundos, se completan solas cuando se desbloquean.
function fgEstado(player, questId) {
  let file = FgServerQuestFile.INSTANCE
  if (!file) return 'bloqueada'
  let buscado = String(questId).toUpperCase()
  let quest = null
  file.forAllQuests(q => { if (String(q.getCodeString()).toUpperCase() === buscado) quest = q })
  if (!quest) return 'bloqueada'
  // TeamData.get(player): getOrCreateTeamData tiene varias versiones y Rhino no sabe cuál elegir con un jugador
  let datos = FgTeamData.get(player)
  if (datos.isCompleted(quest)) return 'completa'
  return datos.areDependenciesComplete(quest) ? 'abierta' : 'bloqueada'
}


// Aviso en el chat solo a este jugador. Se manda aquí, al completar: el comando change_progress no dispara el evento
// de misión completada de FTB Quests.
function fgAvisar(player, titulo) {
  player.tell(Text.gold('✔ Misión completada: ').append(Text.yellow(titulo))
    .append(Text.gray(' (cóbrala en el tablero del spawn)')))
}

let fgErrorAvisado = false
function fgRevisarHitos(player) {
  let p = fgProgreso(player)
  if (!p || p.total <= 0) return
  for (let i = 0; i < FG_HITOS.length; i++) {
    let hito = FG_HITOS[i]
    if (!fgHitoAlcanzado(hito, p)) break // son consecutivas: si no llega a este, tampoco a los siguientes
    let estado
    try {
      estado = fgEstado(player, hito.quest)
    } catch (e) {
      // Sin poder consultar, no se manda el comando: si no, se repetiría cada 5 segundos. Se avisa una vez.
      if (!fgErrorAvisado) console.warn('field_guide: no se pudo consultar FTB Quests: ' + e)
      fgErrorAvisado = true
      return
    }
    if (estado === 'completa') continue
    if (estado === 'bloqueada') break // las siguientes dependen de esta
    console.info(`field_guide: completando ${hito.quest} (${fgTextoHito(hito)}) para ${player.username}`)
    player.server.runCommandSilent(`ftbquests change_progress ${player.username} complete ${hito.quest}`)
    fgAvisar(player, 'Field Guide ' + (hito.mob ? '#1' : hito.porcentaje + '%'))
  }
}

// Varios descubrimientos en el mismo tick se revisan una sola vez, en el tick siguiente.
let fgPendientes = {}
function fgProgramarRevision(player, ticks) {
  let nombre = String(player.username)
  if (fgPendientes[nombre]) return
  fgPendientes[nombre] = true
  player.server.scheduleInTicks(ticks, () => {
    delete fgPendientes[nombre]
    let p = player.server.getPlayerList().getPlayerByName(nombre) // getPlayer(texto) de KubeJS lo toma como UUID
    if (p) fgRevisarHitos(p)
  })
}

FieldGuideEvents.entryUnlocked(event => {
  fgProgramarRevision(event.getEntity(), 1)
})

// Respaldo por si el evento no llega: cada 5 segundos se revisa a cada jugador conectado.
const FG_INTERVALO = 100 // ticks
PlayerEvents.tick(event => {
  let player = event.player
  if (player.tickCount % FG_INTERVALO !== 0) return
  fgRevisarHitos(player)
})

// Al entrar: el progreso de Field Guide se carga al conectarse, así que se revisa un par de segundos después.
PlayerEvents.loggedIn(event => {
  fgProgramarRevision(event.player, 40)
})

function fgMostrarResumen(player) {
  let p = fgProgreso(player)
  if (!p || p.total <= 0) {
    player.tell(Text.red('El Field Guide todavía no está cargado. Prueba de nuevo en unos segundos.'))
    return
  }
  player.tell(Text.gold(`=== Field Guide: ${p.descubiertas}/${p.total} (${fgPct(p.descubiertas, p.total)}%) ===`))
  p.categorias.forEach(cat => {
    let linea = Text.of('').append(Text.translatable(cat.clave).yellow()).append(Text.white(`: ${cat.descubiertas}/${cat.entradas.length} (${fgPct(cat.descubiertas, cat.entradas.length)}%)`))
    if (cat.faltan.length > 0) {
      linea = linea.append(Text.aqua('  [ver faltantes]')
        .clickRunCommand(`/${FG_COMANDO} faltan ${cat.alias}`)
        .hover(Text.of(`/${FG_COMANDO} faltan ${cat.alias}`)))
    }
    player.tell(linea)
  })
  let siguiente = FG_HITOS.find(h => !fgHitoAlcanzado(h, p))
  if (siguiente) {
    if (siguiente.mob) {
      player.tell(Text.gray(`Próximo hito: ${fgTextoHito(siguiente)} (analiza un animal, monstruo o jefe con el catalejo)`))
    } else {
      let necesarias = Math.ceil(siguiente.porcentaje * p.total / 100)
      player.tell(Text.gray(`Próximo hito: ${fgTextoHito(siguiente)} (te faltan ${necesarias - p.descubiertas} entradas)`))
    }
  } else {
    player.tell(Text.green('¡Completaste todos los hitos del Field Guide!'))
  }
}

function fgMostrarFaltantes(player, nombreCategoria, pagina) {
  let p = fgProgreso(player)
  if (!p || p.total <= 0) {
    player.tell(Text.red('El Field Guide todavía no está cargado. Prueba de nuevo en unos segundos.'))
    return
  }
  let buscado = String(nombreCategoria).toLowerCase()
  let cat = p.categorias.find(c => c.alias === buscado || c.ruta === buscado)
  if (!cat) {
    player.tell(Text.red(`No existe la categoría "${nombreCategoria}". Usa: ${p.categorias.map(c => c.alias).join(', ')}`))
    return
  }
  if (cat.faltan.length === 0) {
    player.tell(Text.of('').append(Text.translatable(cat.clave).green()).append(Text.green(': ¡no te falta nada!')))
    return
  }
  // Ordenadas por mod y luego por id
  let faltan = cat.faltan.map(id => {
    let real = fgIdReal(id)
    return { id: real.id, mod: fgNombreMod(real.ns), clave: fgClaveEntrada(id) }
  })
  faltan.sort((a, b) => a.mod === b.mod ? (a.id < b.id ? -1 : 1) : (a.mod < b.mod ? -1 : 1))
  let paginas = Math.ceil(faltan.length / FG_POR_PAGINA)
  pagina = Math.min(Math.max(pagina, 1), paginas)
  player.tell(Text.of('').append(Text.gold('=== Te faltan en ')).append(Text.translatable(cat.clave).gold())
    .append(Text.gold(`: ${faltan.length} (página ${pagina}/${paginas}) ===`)))
  player.tell(Text.gray('Pasa el cursor sobre un nombre para ver su ficha; haz clic para copiar su ID.'))
  faltan.slice((pagina - 1) * FG_POR_PAGINA, pagina * FG_POR_PAGINA).forEach(f => {
    // Cada componente se crea aquí mismo: ninguno se comparte entre la línea y su ficha.
    let ficha = Text.of('')
      .append(fgTextoNombre(f).yellow()).append(Text.of('\n'))
      .append(Text.gray('Mod: ')).append(Text.white(f.mod)).append(Text.of('\n'))
      .append(Text.gray('Categoría: ')).append(Text.translatable(cat.clave).white()).append(Text.of('\n'))
      .append(Text.darkGray(f.id)).append(Text.of('\n\n'))
      .append(Text.aqua('Clic para copiar el ID'))
    let nombre = fgTextoNombre(f).white().hover(ficha).clickCopy(f.id)
    player.tell(Text.of('').append(Text.gray('- ')).append(nombre).append(Text.gray(`  (${f.mod})`)))
  })
  if (paginas > 1) {
    let nav = Text.of('')
    if (pagina > 1) nav = nav.append(Text.aqua('[< anterior]').clickRunCommand(`/${FG_COMANDO} faltan ${cat.alias} ${pagina - 1}`)).append(Text.of('  '))
    if (pagina < paginas) nav = nav.append(Text.aqua('[siguiente >]').clickRunCommand(`/${FG_COMANDO} faltan ${cat.alias} ${pagina + 1}`))
    player.tell(nav)
  }
}

ServerEvents.commandRegistry(event => {
  event.register(FgCommands.literal(FG_COMANDO)
    .executes(ctx => {
      let player = ctx.source.playerOrException
      fgRevisarHitos(player)
      fgMostrarResumen(player)
      return 1
    })
    .then(FgCommands.literal('faltan')
      .then(FgCommands.argument('categoria', FgStringArg.word())
        .suggests((ctx, builder) => {
          try { fgCategorias().forEach(c => builder.suggest(c.alias)) } catch (e) { }
          return builder.buildFuture()
        })
        .executes(ctx => {
          fgMostrarFaltantes(ctx.source.playerOrException, FgStringArg.getString(ctx, 'categoria'), 1)
          return 1
        })
        .then(FgCommands.argument('pagina', FgIntArg.integer(1))
          .executes(ctx => {
            fgMostrarFaltantes(ctx.source.playerOrException, FgStringArg.getString(ctx, 'categoria'), FgIntArg.getInteger(ctx, 'pagina'))
            return 1
          })))))
})
