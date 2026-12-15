// Aviso privado de cambios recientes durante los primeros ingresos de cada versión.
const AVISO_VERSION = 'pichucraft_aviso_cambios_20261214_v6'
const AVISO_MAX_INGRESOS = 3
const AVISO_MENSAJE = Text.of('')
  .append(Text.gold('━━━━━━━━━━━━━━━━━━━━\n'))
  .append(Text.gold('━━━ [PichuCraft] Novedades ━━━\n'))
  .append(Text.green('• Misiones\n'))
  .append(Text.of('Hay misiones nuevas y un nuevo capítulo: Cazar recompensas.\n'))
  .append(Text.lightPurple('• Smithstones\n'))
  .append(Text.of('Pueden aparecer como recompensa en algunos encargos de Bountiful; lean las misiones para saber más.\n'))
  .append(Text.aqua('• Create\n'))
  .append(Text.of('Hay misiones de progresión para Create. Son solo una pincelada del mod: ¡investiguen más por su cuenta!\n'))
  .append(Text.gold('• Minimapa de Diorama\n'))
  .append(Text.of('El minimapa está disponible. Para mostrarlo u ocultarlo, vayan a Opciones → Controles → Asignación de teclas, busquen Diorama y asignen una tecla a la opción de mostrar u ocultar el minimapa.\n'))
  .append(Text.green('• Segunda mochila\n'))
  .append(Text.of('Ahora pueden equipar una segunda mochila. La segunda ranura empieza bloqueada y se desbloquea con niveles de experiencia.\n'))
  .append(Text.gold('━━━━━━━━━━━━━━━━━━━━'))

PlayerEvents.loggedIn(event => {
  let player = event.player
  let datos = player.persistentData
  let ingresos = datos.getInt(AVISO_VERSION)
  if (ingresos >= AVISO_MAX_INGRESOS) return

  datos.putInt(AVISO_VERSION, ingresos + 1)
  player.tell(AVISO_MENSAJE)
})

ServerEvents.commandRegistry(event => {
  let Commands = event.commands
  event.register(Commands.literal('avisocambios')
    .requires(source => source.hasPermission(2))
    .executes(ctx => {
      let player = ctx.source.getPlayerOrException()
      player.tell(AVISO_MENSAJE)
      return 1
    }))
})
