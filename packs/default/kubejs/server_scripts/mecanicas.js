// Misiones de mecánicas (tarea "custom"): el cliente avisa cuando el jugador abre la pantalla de una mecánica
// (client_scripts/mecanicas_cliente.js) y aquí se completa la misión. Antes se pregunta a FTB Quests si ya está
// completa, así un reinicio de misiones se respeta. Si está bloqueada (la anterior no está hecha), se
// anota en el jugador y misiones_completadas.js la completa cuando se desbloquea. Solo se aceptan las mecánicas de la tabla.

const MEC_CANAL = 'fdz_mecanica' // igual que en client_scripts/mecanicas_cliente.js
const MEC_MISIONES = {
  emi: '7321A97736431EB9',         // EMI: abrir las recetas de un ítem
  mapa: '7ACE2D2C34C2C4CB',        // Mapa (Diorama): abrir el mapa
  habilidades: '4148E81F77C956F3'  // Árbol de habilidades (Pufferfish's Skills): abrir el árbol
}

const MEC_TITULOS = { emi: 'EMI', mapa: 'Mapa', habilidades: 'Árbol de habilidades' }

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

NetworkEvents.dataReceived(MEC_CANAL, event => {
  let player = event.player
  let cual = String(event.data.getString('cual'))
  if (!player || !MEC_MISIONES.hasOwnProperty(cual)) return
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
})
