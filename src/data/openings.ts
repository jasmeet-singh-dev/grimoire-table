import type { Script } from '../types'
import { CLOCKTOWER_EXAMPLES, clocktowerStory } from './clocktower'
import { CLOSE_EYES } from './storyLines'

// What I read out before a game, in order: how the game works, how to get your
// character, and then the story, which sets the scene and leads straight into the
// first night. The stories are my own, so change them freely. They name characters from
// the script, which tells players nothing: every character on the sheet might be in play.

export interface OpeningSection {
  id: string
  title: string
  paragraphs: string[]
}

export interface Opening {
  title: string
  sections: OpeningSection[]
}


/** The story for a script with Minion and Demon info steps, when there is no story for it. */
function plainStory(script: Script): string[] {
  return [
    `Welcome, everyone, to ${script.name}.`,
    'Something wicked has come to this quiet town. An evil hides among you, wearing the face of a friend, and it has helpers ready to lie for it.',
    'The good people of the town have gifts of their own: they learn things in the night, protect each other and test their suspicions by day. Find the evil one and the town is saved. Fail, and the town falls into darkness.',
    CLOSE_EYES,
  ]
}

// Werewolf: a line for each role the game has, so a custom card set gets its own story.
const WEREWOLF_CAMEOS: Record<string, string> = {
  seer: 'The Seer dreams true dreams, and each night may learn one neighbour\'s secret.',
  bodyguard: 'The Bodyguard keeps watch in the dark outside one cottage each night.',
  witch: 'The Witch brews two potions in a little cottage by the well: one to heal, and one to kill.',
  hunter: 'And the Hunter never goes down without taking someone with them.',
  mason: 'The Masons meet in secret, and know that they at least can trust each other.',
  cupid: 'Cupid has already chosen two hearts to bind together, for better or for worse.',
  nurse: 'The Nurse keeps a single dose of medicine for the worst night of all.',
  villager: 'Most of you are simple Villagers: farmers, bakers and fishermen, armed with nothing but your wits and your vote.',
}

function werewolfStory(script: Script): string[] {
  const roles = script.roles.filter((r) => r.teamId !== 'werewolves')
  const cameos = roles.map((r) => WEREWOLF_CAMEOS[r.id] ?? `The ${r.name} is here too, with a gift of their own.`)
  return [
    'Welcome to Thornfield Hollow: a tiny village of thatched cottages, wedged between a black forest and a lake that never freezes.',
    'For as long as anyone remembers, the villagers have bolted their doors at night and hung garlic over the windows. Most of them laughed about it. Nobody is laughing now.',
    'Three nights ago old Tobias the shepherd went to check on his flock. In the morning his lantern was found by the lake, still burning, ringed with enormous paw prints that walked away on two legs.',
    'The Werewolves are not in the forest. They are here, at this table. By day they look like anyone else: the baker, the farmer, your oldest friend. By night they hunt together.',
    `But the village is not helpless. ${cameos.join(' ')}`,
    'Each day you will gather on the green, argue, accuse, and vote out whoever you believe is guilty. Choose well: the wolves will be voting too.',
    'The sun is setting over Thornfield Hollow. Hold your loved ones close. The hunt begins tonight.',
    'Everyone, close your eyes. It is night.',
  ]
}

const MAFIA_STORY = [
  'Welcome to Port Haven, a fishing town of narrow streets, salt-stained docks and a harbour that smells of tar and secrets.',
  'For years the town looked away while the Mafia ran the docks. Then last week, the harbour master was found floating under his own pier, and the townspeople decided they had looked away long enough.',
  'The Mafia are not strangers. They sit at this table: the friendly grocer, the quiet schoolteacher, your neighbour. Every night they meet in the dark and choose who will not see the morning.',
  'But Port Haven fights back. The Detective works through the night, quietly checking who can be trusted. The Doctor walks the streets with a black bag, ready to save whoever the Mafia comes for. Somewhere, a Vigilante cleans an old revolver with a single bullet left.',
  'And the Mafia have friends of their own. The Godfather, whom no investigation can touch. The Roleblocker, who keeps the Doctor busy. The Framer, who makes an honest citizen look guilty. And the Jester just wants to see the town hang the wrong person, preferably them.',
  'By day you will gather in the square, argue, nominate and vote. A majority sends one soul to the gallows. Choose well: the Mafia votes too.',
  'The lamps are going out along the harbour. Everyone, close your eyes. It is night.',
]

const BAG_DRAWING = [
  'In a moment I will bring round the bag. When it reaches you, reach in without looking and draw one token. Look at it secretly: do not show it to anyone, and do not react to it.',
  'There are two kinds of token. Blue tokens are good: the Townsfolk and the Outsiders. Red tokens are evil: the Minions and the Demon. The colour tells you which side you are on.',
  'Find your character on the script sheet I gave you. Check that the picture and name on your token match one on the sheet.',
  'Read your character\'s ability carefully, slowly, and more than once. Every word matters. "Each night" is not the same as "once per game", and "you start knowing" means you learn it on the first night only.',
  'If anything about your character is not clear, do not guess and do not ask the table. Put your hand up and I will come to you, or come and ask me quietly. I am your Storyteller, and answering your questions is my job.',
  'When you are sure of your character, hand the token back to me face down. I will keep track of it in my grimoire.',
  'Keep your character secret. You may tell the truth about it, bluff, or lie. That is part of the game. The one thing you may not do is show your token or the script to anyone else.',
]

const CLOCKTOWER_BASICS = [
  'Before anything else, here is how the game works. There are two teams. Good: the Townsfolk and the Outsiders. Evil: the Minions and their Demon. Good wins when the Demon dies. Evil wins when only two players are left alive.',
  'The game is played in nights and days. At night, everyone closes their eyes. I will tap you on the shoulder when it is your turn to wake. Open your eyes only then, and close them when I tell you.',
  'Some of you will learn information at night. Usually it is true, but a player who is drunk or poisoned may be told something false, and they will not know it.',
  'By day, talk to anyone about anything. You may go off in private, whisper, team up or lie. When I call everyone back to the square, nominations begin.',
  'Any living player may nominate once a day, and each player can be nominated once a day. Then we vote: raise your hand to vote for the execution as I go round the circle. To be executed, a player needs votes from at least half of the living players, and more votes than anyone else that day.',
  'Only one player can be executed each day, and there may be none.',
  'If you die, you are not out. You can still talk and you still win or lose with your team. You lose your ability, and you get one ghost vote to use in any single vote for the rest of the game. After that, you cannot vote.',
  'If you are ever unsure what to do, during the game or now, ask me.',
]

const CARD_DRAWING = [
  'In a moment I will hold out the cards face down. When I come to you, take one card. Look at it secretly, and do not let anyone else see it.',
  'Read your card carefully: the name of your role, which side you are on, and what you can do. Read it twice. Some roles act at night, some act when they die, and some have no special power at all, and that is fine.',
  'If anything on your card is not clear, do not ask out loud. Raise your hand and I will come over, or come and ask me quietly. I am your storyteller, and I will explain it.',
  'Keep your card face down in front of you for the whole game. Do not show it, and do not hint at it with your face. You may say anything you like about who you are, true or false.',
  'If you die, your card stays face down: nobody finds out what you were, and you may not tell them. All the cards are turned over only when the game is over.',
  'If you are killed or lynched, you are out. Stay quiet, keep your eyes closed at night, and please do not give hints to the living.',
]

const WEREWOLF_BASICS = [
  'Villagers win if they find and lynch every werewolf. Werewolves win when there are as many werewolves left as villagers.',
  'At night, everyone closes their eyes. When I call your role, wake up quietly, do what your card says by pointing, then close your eyes again. I call every role every night, even ones that might not be in the game, so listen only for yours.',
  'By day, everyone talks. Accuse, defend, bluff. Anyone may nominate a suspect; another player must second it before we vote. If more than half of the living vote yes, that player is lynched at once and the day is over.',
]

/**
 * What each character does, with an example, read out before the game so everyone
 * knows every role (the ones in play and the ones that might be). By character id
 * (lower case, letters and digits only).
 */
// Moderated games (Werewolf, Mafia) and storyteller scripts keep separate lists: some
// names repeat with different abilities (a Witch or a Godfather
// can mean different things in different games).
const MODERATED_EXAMPLES: Record<string, string> = {
  // Werewolf
  villager: 'You have no special power, but your vote is your weapon: listen, ask questions, and help lynch the werewolves.',
  werewolf: 'At night the werewolves open their eyes together and silently point to agree on one victim. By day, you pretend to be a villager.',
  seer: 'You point at Sam, and I give you a thumbs up: Sam is a werewolf. Careful: if you tell everyone too soon, the werewolves may kill you tonight.',
  mason: 'On the first night the Masons open their eyes and see each other, so each knows the other is a villager they can trust.',
  bodyguard: 'You point at Priya. If the werewolves choose Priya tonight, she survives. You cannot protect yourself.',
  witch: "I point at tonight's victim: you may save them with your healing potion (thumbs up), and you may point at someone to poison them. Each potion works once per game.",
  hunter: 'If you die, killed by the werewolves or lynched by the village, you immediately point at someone, and they die with you.',
  // Mafia
  townsperson: 'You have no power at night, but you vote: listen for whose story changes, and help lynch the Mafia.',
  detective: 'You point at Sam and I give you a thumbs up: Sam is in the Mafia. But a Godfather would get a thumbs down, and a player the Framer framed tonight gets a thumbs up even if innocent.',
  doctor: 'You point at Priya. If the Mafia (or the Vigilante) tries to kill Priya tonight, she survives, and in the morning I say nobody died.',
  vigilante: 'On night three you point at Sam: Sam dies. If Sam was innocent, the Town just lost a member, and you have no shot left.',
  mafioso: 'At night the Mafia open their eyes together and silently point to agree on one victim. By day you defend your teammates without looking like you are.',
  godfather: 'The Detective investigates you and gets a thumbs down, so you can even claim the Detective cleared you.',
  roleblocker: 'You block Priya, the Doctor: tonight her save does nothing, so the Mafia kill goes through.',
  framer: 'You frame Sam. If the Detective checks Sam tonight, they get a thumbs up and may lead the Town to lynch an innocent.',
  jester: 'You act a little too suspicious on purpose. If the Town lynches you, you win, and everyone else loses.',
}

/** The Werewolf option of an elected Mayor, explained like a character. */
const ELECTED_MAYOR =
  "The Mayor (elected, not a card): on the first day the village votes for a Mayor. The Mayor's vote counts twice, and when the Mayor dies they choose who takes over. For example, with 10 players alive, 5 hands including the Mayor's make 6 votes: a majority."

/** Every character on the script, what it does, and an example, grouped by team. */
function characterGuide(script: Script, options: { mayorRule?: boolean }): OpeningSection[] {
  const key = (id: string) => id.toLowerCase().replace(/[^a-z0-9]/g, '')
  const paragraphs: string[] = []
  for (const team of script.teams) {
    const roles = script.roles.filter((r) => r.teamId === team.id)
    if (!roles.length) continue
    paragraphs.push(`${team.label}:`)
    for (const r of roles) {
      const example = (isClocktower(script) ? CLOCKTOWER_EXAMPLES : MODERATED_EXAMPLES)[key(r.id)]
      paragraphs.push(`${r.name}. ${r.ability ?? ''}${example ? ` For example: ${example}` : ''}`.trim())
    }
  }
  if (options.mayorRule && !isClocktower(script)) paragraphs.push(ELECTED_MAYOR)
  return paragraphs.length ? [{ id: 'characters', title: 'The characters', paragraphs }] : []
}

/** Storyteller scripts have Minion and Demon info steps; everything else is played like Werewolf. */
export function isClocktower(script: Script): boolean {
  return script.nightSteps?.some((s) => s.id === 'minioninfo') ?? true
}

/**
 * First how to play, then what every character does (with an example), then how to get a
 * character, then the story that starts the night.
 */
export function openingFor(script: Script, options: { mayorRule?: boolean } = {}): Opening {
  if (isClocktower(script)) {
    return {
      title: script.name,
      sections: [
        { id: 'basics', title: 'How to play', paragraphs: CLOCKTOWER_BASICS },
        ...introduction(script),
        ...characterGuide(script, options),
        { id: 'draw', title: 'Drawing your token', paragraphs: BAG_DRAWING },
        { id: 'story', title: 'The story', paragraphs: clocktowerStory(script) ?? plainStory(script) },
      ],
    }
  }
  const rules = introduction(script)
  return {
    title: script.name,
    sections: [
      // The script's own rules, when it has them, replace the short version.
      ...(rules.length > 0 ? rules : [{ id: 'basics', title: 'How to play', paragraphs: WEREWOLF_BASICS }]),
      ...characterGuide(script, options),
      { id: 'draw', title: 'Drawing your card', paragraphs: CARD_DRAWING },
      { id: 'story', title: 'The story', paragraphs: script.teams.some((t) => t.id === 'mafia') ? MAFIA_STORY : werewolfStory(script) },
    ],
  }
}

function introduction(script: Script): OpeningSection[] {
  const lines = script.introduction?.map((l) => l.text) ?? []
  return lines.length > 0 ? [{ id: 'rules', title: 'The rules', paragraphs: lines }] : []
}
