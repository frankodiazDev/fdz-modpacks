// Block & Board: completa dos misiones del capítulo "Misiones" (tarea "custom", solo las completa este script).
// - "Un juego de mesa": al tener en el inventario cualquier juego del mod (ítems mctabletop:*_board).
// - "Partida en compañía": cada 5 segundos, si el jugador está sentado en una mesa de juego con otro jugador
//   (no un bot) y la partida ya tiene al menos una jugada. Jugar solo no cuenta.
// Antes de mandar el comando se pregunta a FTB Quests si la misión ya está completa (así un reinicio se respeta).

const BB_MISION_JUEGO = '6F38F8C6E537BE52'
const BB_MISION_PARTIDA = '19212F7B05A6F60C'
const BB_INTERVALO = 100 // ticks entre revisiones de las mesas cercanas
const BB_RADIO_CHUNKS = 1 // chunks alrededor del jugador donde se buscan mesas (1 = 3x3 chunks)

const BB_TITULOS = {}
BB_TITULOS[BB_MISION_JUEGO] = 'Un juego de mesa'
BB_TITULOS[BB_MISION_PARTIDA] = 'Partida en compañía'

// Aviso en el chat solo a este jugador. Se manda aquí, al completar: el comando change_progress no dispara el evento
// de misión completada de FTB Quests.
function bbAvisar(player, titulo) {
  player.tell(Text.gold('✔ Misión completada: ').append(Text.yellow(titulo))
    .append(Text.gray(' (cóbrala en el tablero del spawn)')))
}

const BbServerQuestFile = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile')
const BbTeamData = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData')
const BbAsiento = Java.loadClass('com.mctabletop.core.game.Player') // ONE, TWO, THREE, FOUR

let bbErrorAvisado = false

// 'completa', 'bloqueada' (la anterior no está hecha) o 'abierta'. Sin archivo de misiones no se manda nada.
function bbEstado(player, questId) {
  let file = BbServerQuestFile.INSTANCE
  if (!file) return 'completa'
  let quest = null
  file.forAllQuests(q => { if (String(q.getCodeString()) === questId) quest = q })
  if (!quest) return 'completa'
  let datos = BbTeamData.get(player)
  if (datos.isCompleted(quest)) return 'completa'
  return datos.areDependenciesComplete(quest) ? 'abierta' : 'bloqueada'
}

// Completada, o ya anotada para cuando se desbloquee: no hace falta seguir revisando
function bbYaHecha(player, questId) {
  return bbEstado(player, questId) === 'completa' || player.persistentData.contains('fdz_hecho_' + questId)
}

function bbCompletar(player, questId) {
  let estado
  try {
    estado = bbEstado(player, questId)
  } catch (e) {
    if (!bbErrorAvisado) console.warn('block_and_board: no se pudo consultar FTB Quests: ' + e)
    bbErrorAvisado = true
    return
  }
  if (estado === 'completa') return
  if (estado === 'bloqueada') {
    // Se anota y la completa misiones_completadas.js cuando se desbloquee
    player.persistentData.putString('fdz_hecho_' + questId, BB_TITULOS[questId]) // el valor es el título, para el aviso
    return
  }
  console.info(`block_and_board: completando ${questId} para ${player.username}`)
  player.server.runCommandSilent(`ftbquests change_progress ${player.username} complete ${questId}`)
  bbAvisar(player, BB_TITULOS[questId])
}

// ¿Esta mesa tiene al jugador sentado, a otro jugador real sentado y al menos una jugada?
function bbJuegaConAlguien(mesa, uuid) {
  if (!mesa.isSeated(uuid) || mesa.moveCount() < 1) return false
  let asientos = BbAsiento.values()
  for (let i = 0; i < asientos.length; i++) {
    let otro = mesa.seat(asientos[i])
    if (otro && !otro.equals(uuid) && mesa.bot(asientos[i]) == null) return true
  }
  return false
}

function bbRevisarMesas(player) {
  let uuid = player.getProfile().getId() // KubeJS no expone getUUID()
  let cx = player.blockX >> 4
  let cz = player.blockZ >> 4
  for (let dx = -BB_RADIO_CHUNKS; dx <= BB_RADIO_CHUNKS; dx++) {
    for (let dz = -BB_RADIO_CHUNKS; dz <= BB_RADIO_CHUNKS; dz++) {
      if (!player.level.hasChunk(cx + dx, cz + dz)) continue
      let encontrado = false
      player.level.getChunk(cx + dx, cz + dz).getBlockEntities().values().forEach(be => {
        // Solo las mesas de Block & Board tienen isSeated y moveCount
        if (!encontrado && be.isSeated && be.moveCount && bbJuegaConAlguien(be, uuid)) encontrado = true
      })
      if (encontrado) return true
    }
  }
  return false
}

PlayerEvents.inventoryChanged(event => {
  let id = String(event.item.id)
  if (id.indexOf('mctabletop:') === 0 && id.endsWith('_board')) bbCompletar(event.player, BB_MISION_JUEGO)
})

PlayerEvents.tick(event => {
  let player = event.player
  if (player.tickCount % BB_INTERVALO !== 50) return // desfasado de field_guide.js, que revisa en 0
  let hecha
  try { hecha = bbYaHecha(player, BB_MISION_PARTIDA) } catch (e) { return }
  if (hecha) return
  let juega = false
  try {
    juega = bbRevisarMesas(player)
  } catch (e) {
    if (!bbErrorAvisado) console.warn('block_and_board: no se pudieron revisar las mesas: ' + e)
    bbErrorAvisado = true
  }
  if (juega) bbCompletar(player, BB_MISION_PARTIDA)
})
