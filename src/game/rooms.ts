// The eight rooms of Lantern Locks, drawn as text, one character a cell.
//
//   #  stone wall            .  floor             P  where the player enters
//   E  the exit gate (opens once every lock in the room has been lit)
//   > v < ^  the lantern, and the way it shines
//   a b c d  a mirror the player can turn, first set - \ | /
//   1 2 3 4  a prism the player can turn: it sends light out of two faces, east and south,
//            then south and west, west and north, north and east
//   R G B    a coloured glass that lets only its own colour through
//   K        a lock that wants white light; X red, Y green, Z blue
//   o        an eye crystal: while light falls on it, every door in the room stands open
//   D        a door that blocks light and the player until the eye is lit
//
// Rows run north to south, columns west to east.

export interface RoomPlan {
  name: string;
  /** One sentence shown on arrival. */
  hint: string;
  rows: string[];
}

export const ROOMS: RoomPlan[] = [
  {
    name: 'First Light',
    hint: 'Walk up to the mirror and turn it so the beam falls on the lock.',
    rows: [
      '#########',
      '#>..a...#',
      '#.......#',
      '#.P.....E',
      '#.......#',
      '#...K...#',
      '#########',
    ],
  },
  {
    name: 'Two Turns',
    hint: 'Light bends at every mirror. Turn both to reach the lock.',
    rows: [
      '###########',
      '#v........#',
      '#.........#',
      '#.........#',
      '#a...c....#',
      '#.........#',
      '#.P.......#',
      '#....K....#',
      '#########E#',
    ],
  },
  {
    name: 'The Prism',
    hint: 'A prism splits the beam in two. Light both locks at once.',
    rows: [
      '###########',
      '#....K....#',
      '#.........#',
      '#.........#',
      '#....2...K#',
      '#.........#',
      '#....^....#',
      '#..P......#',
      '#####E#####',
    ],
  },
  {
    name: 'Red Glass',
    hint: 'Coloured glass tints the beam. The red lock wants red light only.',
    rows: [
      '#####E#####',
      '#.........#',
      '#.v.......#',
      '#.........#',
      '#.3..c.R.X#',
      '#.........#',
      '#.........#',
      '#.K...P...#',
      '###########',
    ],
  },
  {
    name: 'Cold Colours',
    hint: 'Blue for the blue lock, green for the green. Wrong colours do nothing.',
    rows: [
      '###########E#',
      '#...........#',
      '#.>...3...a.#',
      '#...........#',
      '#.....B.....#',
      '#...........#',
      '#.........G.#',
      '#...........#',
      '#.Z...b...Y.#',
      '#...P.......#',
      '#############',
    ],
  },
  {
    name: 'The Watching Eye',
    hint: 'The door opens only while light falls on the eye crystal.',
    rows: [
      '###########',
      '#.........#',
      '#.>..2..o.#',
      '#.........#',
      '#....d....#',
      '#.........E',
      '#....D....#',
      '#.........#',
      '#....K..P.#',
      '###########',
    ],
  },
  {
    name: 'Red Behind the Door',
    hint: 'Two prisms, one eye, one door. Keep the eye lit while the red light passes.',
    rows: [
      '#############',
      '#...........#',
      '#.v.......o.#',
      '#...........#',
      '#.a...3...2K#',
      '#...........#',
      '#.....R.....#',
      '#...........#',
      '#.....D.....#',
      '#...........#',
      '#..P..X.....#',
      '##########E##',
    ],
  },
  {
    name: 'The Last Lock',
    hint: 'Everything at once: split, tint, open the door, and light both locks.',
    rows: [
      '#######E#######',
      '#.............#',
      '#.>...3.....o.#',
      '#.............#',
      '#.....4.G.a...#',
      '#.............#',
      '#.....B.......#',
      '#.............#',
      '#.....D.......#',
      '#.............#',
      '#.Z...b...Y...#',
      '#......P......#',
      '###############',
    ],
  },
];
