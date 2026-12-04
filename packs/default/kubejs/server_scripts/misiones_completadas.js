// Qué pasa cuando se completa una misión. La cola la llena startup_scripts/misiones_eventos.js con las misiones que
// FTB Quests completa por su cuenta (ítems, marcar). Las que completan nuestros scripts con change_progress no
// disparan ese evento: esos scripts mandan su propio aviso.
// - progression_mode "linear" (config/ftbquests/quests/data.snbt): las flechas bloquean.
// - Aviso en el chat solo para las misiones que piden hacer algo (tarea custom); lo manda el script que la completa
//   (field_guide.js, mecanicas.js, block_and_board.js, o este para las anotadas). Las de ítems y marcar no avisan.
// - Al completarse una misión se revisa el inventario actual para las que se acaban de desbloquear (FTB Quests solo
//   revisa cuando cambia el inventario).
// - Misiones que piden hacer algo y se hicieron mientras estaban bloqueadas: field_guide.js no las completa (revisa
//   cada 5 s y las completa al desbloquearse); mecanicas.js y block_and_board.js las anotan en el jugador
//   (persistentData "fdz_hecho_<ID>" = título) y aquí se completan cuando se desbloquean. También al entrar al mundo.

const MqServerQuestFile = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile')
const MqTeamData = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData')
const MqListener = Java.loadClass('dev.ftb.mods.ftbquests.util.FTBQuestsInventoryListener')
const MqItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')

const MQ_MARCA = 'fdz_hecho_'
const MQ_REVISION_AL_ENTRAR = 60 // ticks después de entrar
const MQ_INTERVALO = 100 // revisión periódica (5 s)
const MQ_DESFASE = 75    // desfasado de field_guide.js (0) y block_and_board.js (50)

let mqErrorAvisado = false

function mqError(e) {
  if (!mqErrorAvisado) console.warn('misiones_completadas: ' + e)
  mqErrorAvisado = true
}

function mqAvisar(player, titulo) {
  player.tell(Text.gold('✔ Misión completada: ').append(Text.yellow(titulo))
    .append(Text.gray(' (cóbrala en el tablero del spawn)')))
}

// Completa las misiones anotadas que ya se desbloquearon; borra las marcas de las que ya están completas.
// Devuelve true si completó alguna.
function mqCompletarAnotadas(player) {
  let file = MqServerQuestFile.INSTANCE
  if (!file) return false
  let marcas = player.persistentData
  let ids = []
  marcas.getAllKeys().forEach(k => {
    k = String(k)
    if (k.indexOf(MQ_MARCA) === 0) ids.push(k.substring(MQ_MARCA.length))
  })
  if (ids.length === 0) return false
  let datos = MqTeamData.get(player)
  let completo = false
  file.forAllQuests(quest => {
    let id = String(quest.getCodeString())
    if (ids.indexOf(id) < 0) return
    if (datos.isCompleted(quest)) {
      marcas.remove(MQ_MARCA + id)
    } else if (datos.areDependenciesComplete(quest)) {
      let titulo = String(marcas.getString(MQ_MARCA + id)) || 'una misión'
      marcas.remove(MQ_MARCA + id)
      console.info(`misiones_completadas: completando ${id} para ${player.username} (lo hizo con la misión bloqueada)`)
      player.server.runCommandSilent(`ftbquests change_progress ${player.username} complete ${id}`)
      mqAvisar(player, titulo)
      completo = true
    }
  })
  return completo
}

function mqRevisar(player) {
  try {
    MqListener.detect(player, MqItemStack.EMPTY, 0) // inventario actual contra las misiones desbloqueadas
    // Las que se completan aquí no disparan el evento: se repite hasta que no quede ninguna lista
    for (let i = 0; i < 10 && mqCompletarAnotadas(player); i++) MqListener.detect(player, MqItemStack.EMPTY, 0)
  } catch (e) {
    mqError(e)
  }
}

ServerEvents.tick(event => {
  let cola = global.fdzMisionesCompletadas
  if (!cola || cola.isEmpty()) return
  // Se copia y se vacía antes de procesar: lo que se complete ahora entra a la cola para el próximo tick
  let entradas = cola.toArray()
  cola.clear()
  let revisar = {}
  for (let i = 0; i < entradas.length; i++) {
    let nombre = String(entradas[i]).split('\t')[0]
    let player = event.server.getPlayerList().getPlayerByName(nombre) // getPlayer(texto) de KubeJS lo toma como UUID
    if (player) revisar[nombre] = player
  }
  Object.keys(revisar).forEach(nombre => mqRevisar(revisar[nombre]))
})

// Al entrar, y cada 5 s: las misiones que completan los scripts no disparan el evento, así que lo que desbloquean
// (ítems que ya tenés, misiones anotadas) se revisa también aquí
PlayerEvents.tick(event => {
  let t = event.player.tickCount
  if (t === MQ_REVISION_AL_ENTRAR || t % MQ_INTERVALO === MQ_DESFASE) mqRevisar(event.player)
})
