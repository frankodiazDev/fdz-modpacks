// Misiones de mecánicas (tarea "custom"): el cliente avisa cuando el jugador abre la pantalla de una mecánica
// (client_scripts/mecanicas_cliente.js) y aquí se completa la misión. Antes se pregunta a FTB Quests si ya está
// completa, así un reinicio de misiones se respeta. Si está bloqueada (la anterior no está hecha), se
// anota en el jugador y misiones_completadas.js la completa cuando se desbloquea. Solo se aceptan las mecánicas de la tabla.
// El parry (Shield n Parry) no tiene pantalla: lo detecta el servidor (ver abajo, al final del archivo).

const MEC_CANAL = 'fdz_mecanica' // igual que en client_scripts/mecanicas_cliente.js
const MEC_MISIONES = {
  emi: '7321A97736431EB9',         // EMI: abrir las recetas de un ítem
  mapa: '7ACE2D2C34C2C4CB',        // Mapa (Diorama): abrir el mapa
  habilidades: '4148E81F77C956F3', // Árbol de habilidades (Pufferfish's Skills): abrir el árbol
  parry: '415BFD3C58E9CCFC'        // Parry (Shield n Parry): un parry exitoso
}

const MEC_TITULOS = { emi: 'EMI', mapa: 'Mapa', habilidades: 'Árbol de habilidades', parry: 'Parry' }

// Aviso en el chat solo a este jugador. Se manda aquí, al completar: el comando change_progress no dispara el evento
// de misión completada de FTB Quests.
function mecAvisar(player, titulo) {
  player.tell(Text.gold('✔ Misión completada: ').append(Text.yellow(titulo))
    .append(Text.gray(' (cóbrala en el tablero del spawn)')))
}

const MecServerQuestFile = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile')
const MecTeamData = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData')

// 'completa', 'bloqueada' (la anterior no está hecha) o 'abierta'
function mecEstado(player, questId) {
  let file = MecServerQuestFile.INSTANCE
  if (!file) return 'completa'
  let quest = null
  file.forAllQuests(q => { if (String(q.getCodeString()) === questId) quest = q })
  if (!quest) return 'completa'
  let datos = MecTeamData.get(player)
  if (datos.isCompleted(quest)) return 'completa'
  return datos.areDependenciesComplete(quest) ? 'abierta' : 'bloqueada'
}

// Completa la misión de la mecánica, o la anota si todavía está bloqueada.
function mecCompletar(player, cual) {
  let questId = MEC_MISIONES[cual]
  let estado
  try {
    estado = mecEstado(player, questId)
  } catch (e) {
    console.warn('mecanicas: no se pudo consultar FTB Quests: ' + e)
    return
  }
  if (estado === 'completa') return
  if (estado === 'bloqueada') {
    // Se anota y la completa misiones_completadas.js cuando se desbloquee
    player.persistentData.putString('fdz_hecho_' + questId, MEC_TITULOS[cual]) // el valor es el título, para el aviso
    return
  }
  console.info(`mecanicas: completando ${cual} (${questId}) para ${player.username}`)
  player.server.runCommandSilent(`ftbquests change_progress ${player.username} complete ${questId}`)
  mecAvisar(player, MEC_TITULOS[cual])
}

NetworkEvents.dataReceived(MEC_CANAL, event => {
  let player = event.player
  let cual = String(event.data.getString('cual'))
  if (!player || !MEC_MISIONES.hasOwnProperty(cual) || cual === 'parry') return
  mecCompletar(player, cual)
})

// Parry: Shield n Parry guarda por jugador (PlayerParryHandler.playerData) los fallos seguidos y si el escudo está
// en recuperación. Un parry exitoso deja los fallos en 0 y la recuperación en true; un fallo suma 1 a los fallos.
// La recuperación dura al menos 6 ticks (minCooldownTicks), así que alcanza con revisar cada MEC_PARRY_INTERVALO ticks.
// Cada intento se mira una sola vez (lastAttemptServerTick), y quien ya tiene la marca no se vuelve a consultar.
const MEC_PARRY_INTERVALO = 5
let MecParryHandler = null
try {
  MecParryHandler = Java.loadClass('com.ashalex.shieldnparry.handler.PlayerParryHandler')
} catch (e) {
  console.warn('mecanicas: no se pudo cargar Shield n Parry: ' + e)
}
let mecParryVisto = {} // uuid -> lastAttemptServerTick ya revisado

ServerEvents.tick(event => {
  if (!MecParryHandler || event.server.tickCount % MEC_PARRY_INTERVALO !== 0) return
  let datos = MecParryHandler.playerData
  if (datos.isEmpty()) return
  event.server.getPlayerList().getPlayers().forEach(player => {
    let uuid = player.getProfile().getId()
    let d = datos.get(uuid)
    if (!d || !d.inRecovery || d.consecutiveAttempts != 0) return
    let clave = String(uuid)
    let intento = Number(d.lastAttemptServerTick)
    if (mecParryVisto[clave] === intento) return
    mecParryVisto[clave] = intento
    if (player.persistentData.contains('fdz_hecho_' + MEC_MISIONES.parry)) return
    mecCompletar(player, 'parry')
  })
})
