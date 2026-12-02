// Progresión de jefes y ojos del End.
// - Al primer golpe de un jugador, y cada vez que se suma alguien a la pelea,
//   Power Scale recalcula el jefe con los jugadores cercanos (solo sube).
// - Cada tipo de ojo suma dificultad a cada jugador una sola vez.
// - Al morir un jefe con ojo, todos los que lo golpearon reciben el crédito.

const EYE_DIFFICULTY = 15   // dificultad de Power Scale por tipo de ojo
const FIGHT_RADIUS = 64     // bloques; igual que LOCAL_PLAYER_COUNT(64) en powerscale-common.toml
const FIGHT_TIMEOUT_MS = 60000  // 60 s sin golpes de jugadores = pelea nueva

// Jefes (tag c:bosses) -> ojo que dan, o null si no dan ojo
const BOSSES = {
  'mowziesmobs:ferrous_wroughtnaut': null,
  'mowziesmobs:umvuthi': null,
  'mowziesmobs:sculptor': null,
  'mowziesmobs:frostmaw': 'cold_eye',
  'block_factorys_bosses:sandworm': 'lost_eye',
  'block_factorys_bosses:yeti': null,
  'block_factorys_bosses:infernal_dragon': null,
  'block_factorys_bosses:kraken': 'rogue_eye',
  'block_factorys_bosses:underworld_knight': 'nether_eye',
  'minecraft:wither': 'wither_eye',
  'irons_spellbooks:dead_king': 'undead_eye',
  'irons_spellbooks:fire_boss': null,
  'cataclysm:maledictus': 'cursed_eye',
  'cataclysm:ancient_remnant': 'cryptic_eye',
  'cataclysm:the_harbinger': 'corrupted_eye',
  'cataclysm:the_leviathan': 'black_eye',
  'cataclysm:scylla': null,
  'cataclysm:ignis': 'guardian_eye',
  'cataclysm:netherite_monstrosity': 'evil_eye',
  'cataclysm:ender_guardian': null,
  'minecraft:ender_dragon': null
}

const EYES = ['black_eye', 'cold_eye', 'corrupted_eye', 'cryptic_eye', 'cursed_eye', 'evil_eye',
  'exotic_eye', 'guardian_eye', 'lost_eye', 'magical_eye', 'nether_eye', 'old_eye',
  'rogue_eye', 'undead_eye', 'witch_eye', 'wither_eye']

function dimOf(entity) {
  return String(entity.level.dimension)
}

function playersInFight(boss) {
  let count = 0
  const dim = dimOf(boss)
  boss.server.players.forEach(p => {
    if (p.isAlive() && !p.isSpectator() && dimOf(p) == dim && p.distanceTo(boss.x, boss.y, boss.z) <= FIGHT_RADIUS) count++
  })
  return count
}

function creditEye(player, eye) {
  const data = player.persistentData
  const eyes = data.getCompound('pack_eyes')
  if (eyes.getBoolean(eye)) return
  eyes.putBoolean(eye, true)
  data.put('pack_eyes', eyes)
  player.server.runCommandSilent(`ps_difficulty add ${player.username} ${EYE_DIFFICULTY}`)
  player.tell(Text.literal(`El mundo se vuelve más peligroso para ti (+${EYE_DIFFICULTY} de dificultad).`).gold())
}

EntityEvents.afterHurt(event => {
  const boss = event.entity
  if (!(String(boss.type) in BOSSES)) return
  const attacker = event.source.player
  if (!attacker) return

  const data = boss.persistentData
  const participants = data.getCompound('pack_participants')
  const name = attacker.username
  if (!participants.getBoolean(name)) {
    participants.putBoolean(name, true)
    data.put('pack_participants', participants)
  }

  const now = Date.now()
  if (now - data.getDouble('pack_last_hit') > FIGHT_TIMEOUT_MS) {
    data.putInt('pack_max_players', 0)  // pelea nueva: fuerza el recálculo
  }
  data.putDouble('pack_last_hit', now)

  const count = playersInFight(boss)
  if (count > data.getInt('pack_max_players')) {
    data.putInt('pack_max_players', count)
    boss.server.runCommandSilent(`execute in ${dimOf(boss)} positioned ${boss.x} ${boss.y} ${boss.z} run ps_difficulty reset @e[type=${boss.type},sort=nearest,limit=1]`)
  }
})

EntityEvents.death(event => {
  const boss = event.entity
  const eye = BOSSES[String(boss.type)]
  if (!eye) return
  const participants = boss.persistentData.getCompound('pack_participants')
  boss.server.players.forEach(p => {
    if (participants.getBoolean(p.username)) creditEye(p, eye)
  })
})

// Cualquier ojo que llegue al inventario (incluidos los 4 de mods) cuenta una vez por jugador
EYES.forEach(eye => {
  PlayerEvents.inventoryChanged('endrem:' + eye, event => {
    creditEye(event.player, eye)
  })
})
