// Ojos de End Remastered: solo salen de jefes (LootJS) y de las recetas de mods (pendientes).

const BOSS_EYE_DROPS = {
  'mowziesmobs:frostmaw': 'endrem:cold_eye',
  'block_factorys_bosses:sandworm': 'endrem:lost_eye',
  'minecraft:wither': 'endrem:wither_eye',
  'block_factorys_bosses:underworld_knight': 'endrem:nether_eye',
  'irons_spellbooks:dead_king': 'endrem:undead_eye',
  'cataclysm:maledictus': 'endrem:cursed_eye',
  'block_factorys_bosses:kraken': 'endrem:rogue_eye',
  'cataclysm:the_harbinger': 'endrem:corrupted_eye',
  'cataclysm:ancient_remnant': 'endrem:cryptic_eye',
  'cataclysm:the_leviathan': 'endrem:black_eye',
  'cataclysm:netherite_monstrosity': 'endrem:evil_eye',
  'cataclysm:ignis': 'endrem:guardian_eye'
}

const ALL_EYES = ['black_eye', 'cold_eye', 'corrupted_eye', 'cryptic_eye', 'cursed_eye', 'evil_eye',
  'exotic_eye', 'guardian_eye', 'lost_eye', 'magical_eye', 'nether_eye', 'old_eye',
  'rogue_eye', 'undead_eye', 'witch_eye', 'wither_eye'].map(e => 'endrem:' + e)

LootJS.modifiers(event => {
  // 1) Ningún cofre ni mob da ojos ni sus ingredientes de End Remastered
  event.addTableModifier(/.*/).removeLoot(ALL_EYES.concat(['endrem:witch_pupil', 'endrem:undead_soul']))

  // 2) Cada jefe da su ojo, garantizado
  Object.keys(BOSS_EYE_DROPS).forEach(boss => {
    event.addEntityModifier(boss).addLoot(BOSS_EYE_DROPS[boss])
  })
})

ServerEvents.recipes(event => {
  // Recetas originales de End Remastered
  event.remove({ output: 'endrem:exotic_eye' })
  event.remove({ output: 'endrem:undead_eye' })
  event.remove({ output: 'endrem:witch_eye' })
  // Pendiente: recetas de Witch Eye (Kaleidoscope Tavern), Exotic Eye (Create),
  // Magical Eye (Iron's) y Old Eye (Farmer's Delight)
})
