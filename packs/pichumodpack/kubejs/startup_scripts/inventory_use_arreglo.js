// Arreglo de Inventory Use 1.0.2 (no hay versión nueva): crash al usar un ítem sobre otro en el inventario.
// El mod guarda en ClickButtons qué botón del mouse usa cada jugador, pero solo en el servidor: el cliente se lo manda
// al conectarse. Su evento ItemStackedOnOtherEvent también corre en el cliente, donde no hay nada guardado, y crashea
// el cliente (NullPointerException en ModEvents.onItemStacked). En el servidor pasa lo mismo después de morir, porque
// al reaparecer el jugador es otro objeto y el mod no lo vuelve a guardar.
// Aquí, antes del evento del mod (prioridad más alta), si falta el botón del jugador se lo pone:
// - en el cliente, el de su configuración (inventory_use-client.toml);
// - en el servidor, el que tenía antes de reaparecer o, si no hay, "secondary" (el valor por defecto del mod).
// Es un script de startup para registrar el evento una sola vez (necesita reiniciar el juego para cambiar).

const EventPriority = Java.loadClass('net.neoforged.bus.api.EventPriority')
const ItemStackedOnOtherEvent = Java.loadClass('net.neoforged.neoforge.event.ItemStackedOnOtherEvent')
const PlayerClone = Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$Clone')
const ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer')

let InvUseBotones = null
let InvUseBoton = null
try {
  InvUseBotones = Java.loadClass('de.redstoner_zockt.inventory_use.config.ClickButtons')
  InvUseBoton = Java.loadClass('de.redstoner_zockt.inventory_use.config.ClickButton')
} catch (e) {
  console.warn('inventory_use_arreglo: no está Inventory Use, no se aplica: ' + e)
}

if (InvUseBotones) {
  NativeEvents.onEvent(EventPriority.HIGHEST, ItemStackedOnOtherEvent, event => {
    try {
      let player = event.getPlayer()
      if (!player || InvUseBotones.get(player) != null) return
      let boton = InvUseBoton.SECONDARY
      if (!(player instanceof ServerPlayer)) { // en el cliente (en KubeJS `level` es propiedad, no método)
        try {
          let ClientConfig = Java.loadClass('de.redstoner_zockt.inventory_use.config.ClientConfig')
          boton = ClientConfig.USE_MOUSE_BUTTON.get().getButton()
        } catch (e) { console.warn('inventory_use_arreglo (config del cliente, uso secondary): ' + e) }
      }
      InvUseBotones.put(player, boton)
    } catch (e) { console.warn('inventory_use_arreglo: ' + e) }
  })

  // Al reaparecer (o volver del End) el jugador del servidor es otro objeto: se le copia el botón que tenía.
  NativeEvents.onEvent(PlayerClone, event => {
    try {
      let antes = InvUseBotones.get(event.getOriginal())
      if (antes != null) InvUseBotones.put(event.getEntity(), antes)
    } catch (e) { console.warn('inventory_use_arreglo (clone): ' + e) }
  })
}
