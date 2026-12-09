// Botones de mapa y habilidades en el inventario de supervivencia (no en creativo).
// Siguen al inventario al abrir el libro de recetas y no actúan con un ítem en el cursor.
// Los íconos se dibujan sobre los botones y debajo de los tooltips, sin usar drawString.
// Abrir el mapa o Pufferfish también permite que mecanicas_cliente.js detecte la pantalla.

const MapaInitPost = Java.loadClass('net.neoforged.neoforge.client.event.ScreenEvent$Init$Post')
const MapaRenderPre = Java.loadClass('net.neoforged.neoforge.client.event.ScreenEvent$Render$Pre')
const MapaFrente = Java.loadClass('net.neoforged.neoforge.client.event.ContainerScreenEvent$Render$Foreground')
const MapaInventario = Java.loadClass('net.minecraft.client.gui.screens.inventory.InventoryScreen')
const MapaButton = Java.loadClass('net.minecraft.client.gui.components.Button')
const MapaTooltip = Java.loadClass('net.minecraft.client.gui.components.Tooltip')
const MapaComponent = Java.loadClass('net.minecraft.network.chat.Component')
const MapaItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')
const MapaItems = Java.loadClass('net.minecraft.world.item.Items')
const MapaOptional = Java.loadClass('java.util.Optional')
const MapaPufferfish = Java.loadClass('net.puffish.skillsmod.client.SkillsClientMod')
const MapaTombstone = Java.loadClass('ovh.corail.tombstone.gui.ScreenKnowledge')

let MapaPantalla = null
let MapaListaWaypoints = null
let MapaEditarWaypoint = null
let MapaWaypoints = null
let MapaReglas = null
try {
  MapaPantalla = Java.loadClass('dev.diorama.MapScreen')
  MapaListaWaypoints = Java.loadClass('dev.diorama.waypoint.WaypointListScreen')
  MapaEditarWaypoint = Java.loadClass('dev.diorama.waypoint.WaypointEditScreen')
  MapaWaypoints = Java.loadClass('dev.diorama.waypoint.Waypoints')
  MapaReglas = Java.loadClass('dev.diorama.ServerRules')
} catch (e) {
  MapaPantalla = null
  MapaListaWaypoints = null
  MapaEditarWaypoint = null
  console.warn('mapa_inventario: no se pudieron cargar las clases de Diorama: ' + e)
}

// Posiciones desde la esquina del inventario, en una columna a la izquierda.
const MAPA_BOTON_X = -20
const MAPA_BOTON_Y = 0
const MAPA_BOTON_TAM = 20
const MAPA_BOTON_ESPACIO = 2
const MAPA_BOTON_HUECO_GRUPOS = 22
// [tooltip, ícono, acción], de arriba hacia abajo
const MAPA_BOTONES = [
  ['Arbol de habilidad', new MapaItemStack(MapaItems.PUFFERFISH), 'pufferfish'],
  ['Conocimiento de la muerte', new MapaItemStack(MapaItems.SKELETON_SKULL), 'tombstone'],
  ['Waypoints', new MapaItemStack(MapaItems.LODESTONE), 'lista'],
  ['Añadir waypoint', new MapaItemStack(MapaItems.RED_BANNER), 'nuevo'],
  ['Ver mapa', new MapaItemStack(MapaItems.FILLED_MAP), 'mapa']
]

let mapaBotones = [] // [botón, ícono]
let mapaErrores = {} // avisa una sola vez por handler, para no llenar el log en cada cuadro

function mapaAvisar(donde, e) {
  if (mapaErrores[donde]) return
  mapaErrores[donde] = true
  console.warn('mapa_inventario (' + donde + '): ' + e)
}

function mapaPosicionar(screen) {
  let x = screen.getGuiLeft()
  let y = screen.getGuiTop()
  for (let i = 0; i < mapaBotones.length; i++) {
    let b = mapaBotones[i][0]
    b.setX(x + MAPA_BOTON_X)
    b.setY(y + MAPA_BOTON_Y + i * (MAPA_BOTON_TAM + MAPA_BOTON_ESPACIO) + (i >= 2 ? MAPA_BOTON_HUECO_GRUPOS : 0))
  }
}

function mapaAccion(screen, cual) {
  try {
    if (!screen.getMenu().getCarried().isEmpty()) return
    if (cual == 'pufferfish') {
      MapaPufferfish.getInstance().openScreen(MapaOptional.empty())
    } else if (cual == 'tombstone') {
      if (Client.player) Client.setScreen(new MapaTombstone(Client.player))
    } else {
      if (MapaReglas.sayMapOffHere(Client)) return // Diorama avisa si el mapa está apagado en la dimensión
      if (cual == 'mapa') {
        Client.setScreen(new MapaPantalla())
      } else if (cual == 'nuevo') {
        // Igual que la tecla de Diorama: waypoint en la posición del jugador, sin guardar hasta confirmar.
        let waypoint = MapaWaypoints.atPlayer()
        if (waypoint) Client.setScreen(new MapaEditarWaypoint(screen, waypoint, true))
      } else if (cual == 'lista') {
        Client.setScreen(new MapaListaWaypoints(screen))
      }
    }
  } catch (e) { console.warn('mapa_inventario (' + cual + '): ' + e) }
}

NativeEvents.onEvent(MapaInitPost, event => {
  try {
    let screen = event.getScreen()
    if (!MapaPantalla || !(screen instanceof MapaInventario)) return
    mapaBotones = MAPA_BOTONES.map(op => {
      let boton = MapaButton.builder(MapaComponent.empty(), b => mapaAccion(screen, op[2]))
        .bounds(0, 0, MAPA_BOTON_TAM, MAPA_BOTON_TAM)
        .tooltip(MapaTooltip.create(MapaComponent.literal(op[0])))
        .build()
      event.addListener(boton)
      return [boton, op[1]]
    })
    mapaPosicionar(screen)
  } catch (e) { console.warn('mapa_inventario (botones): ' + e) }
})

NativeEvents.onEvent(MapaRenderPre, event => {
  try {
    let screen = event.getScreen()
    if (!mapaBotones.length || !(screen instanceof MapaInventario)) return
    mapaPosicionar(screen)
  } catch (e) { mapaAvisar('posición', e) }
})

// Este evento ya está desplazado a la esquina del inventario.
NativeEvents.onEvent(MapaFrente, event => {
  try {
    let screen = event.getContainerScreen()
    if (!mapaBotones.length || !(screen instanceof MapaInventario)) return
    let g = event.getGuiGraphics()
    let x0 = screen.getGuiLeft()
    let y0 = screen.getGuiTop()
    mapaBotones.forEach(par => {
      let b = par[0]
      if (b.visible) g.renderItem(par[1], b.getX() - x0 + 2, b.getY() - y0 + 2)
    })
  } catch (e) { mapaAvisar('dibujo', e) }
})
