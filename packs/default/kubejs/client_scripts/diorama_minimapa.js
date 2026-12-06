// Minimapa de Diorama siempre apagado para todos.
// Diorama no deja que el servidor apague solo el minimapa: su código de chat "sin minimapa" cierra también el mapa
// grande y oculta los waypoints. Por eso aquí, en cada tick del cliente, si el ajuste minimap está activo (por la tecla
// de Diorama o por su pantalla de ajustes) se apaga y se guarda. El mapa grande y los waypoints siguen.
// El modo cueva no se bloquea aquí: lo bloquea config/diorama-server.properties (cave-maps-allowed=false).

let DioramaSettings = null
try {
  DioramaSettings = Java.loadClass('dev.diorama.Settings')
} catch (e) {
  console.warn('diorama_minimapa: no se pudo cargar dev.diorama.Settings: ' + e)
}

ClientEvents.tick(event => {
  if (!DioramaSettings) return
  try {
    let s = DioramaSettings.get()
    if (s && s.minimap) {
      s.minimap = false
      s.save()
      console.info('diorama_minimapa: minimapa apagado')
    }
  } catch (e) {
    console.warn('diorama_minimapa: ' + e)
    DioramaSettings = null // no repetir el error en cada tick
  }
})
