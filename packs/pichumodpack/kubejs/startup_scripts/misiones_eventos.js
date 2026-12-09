// Cola de misiones completadas, para los scripts del servidor (server_scripts/misiones_completadas.js).
// El evento de FTB Quests (ObjectCompletedEvent.QUEST) no se puede quitar, y KubeJS solo deja escribir en `global`
// desde los scripts de inicio: por eso se registra aquí, una vez por sesión del juego.
// Solo llegan las misiones que FTB Quests completa por su cuenta: `ftbquests change_progress` no dispara el evento.
// Este script solo anota "jugador<TAB>ID"; la lógica está en el script del servidor, que sí cambia con /reload.
// Los scripts de inicio corren también en el cliente: ahí no se anota nada (nadie vaciaría la cola).
// Cambios en este archivo: reiniciar el juego (y el servidor).

const MeObjectCompleted = Java.loadClass('dev.ftb.mods.ftbquests.events.ObjectCompletedEvent')
const MeEventResult = Java.loadClass('dev.architectury.event.EventResult')
const MeArrayList = Java.loadClass('java.util.ArrayList')

if (!global.fdzMisionesCompletadas) {
  global.fdzMisionesCompletadas = new MeArrayList()
  MeObjectCompleted.QUEST.register(event => {
    try {
      let quest = event.getObject()
      if (quest.getQuestFile().isServerSide()) {
        let id = String(quest.getCodeString())
        event.getOnlineMembers().forEach(player => {
          global.fdzMisionesCompletadas.add(`${player.username}\t${id}`)
        })
      }
    } catch (e) {
      console.warn('misiones_eventos: ' + e)
    }
    return MeEventResult.pass()
  })
}
