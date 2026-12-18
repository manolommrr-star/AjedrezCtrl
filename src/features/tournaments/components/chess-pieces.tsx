/** Juego de piezas propio: misma base y mismos cortes, legible en grande y en pequeño. */

type Shape = { paths: string[]; balls?: [x: number, y: number, r: number][] };

const BASE =
  "M24 101H82a4 4 0 0 1 0 8H24a4 4 0 0 1 0-8ZM17 112H89a6 6 0 0 1 6 6v2a4 4 0 0 1-4 4H15a4 4 0 0 1-4-4v-2a6 6 0 0 1 6-6Z";
/** Collar y cuello que comparten dama y rey. */
const ROYAL_STEM = [
  "M29.5 76H76.5a3.5 3.5 0 0 1 0 7H29.5a3.5 3.5 0 0 1 0-7Z",
  "M34 86H72C73 91 76 95 80 98H26C30 95 33 91 34 86Z",
];

function piece({ paths, balls = [] }: Shape) {
  return function Piece({ className }: { className?: string }) {
    return (
      <svg viewBox="0 0 106 126" fill="currentColor" fillRule="evenodd" aria-hidden="true" className={className}>
        {balls.map(([x, y, r]) => (
          <circle key={x} cx={x} cy={y} r={r} />
        ))}
        {[...paths, BASE].map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    );
  };
}

export const Pawn = piece({
  paths: [
    "M34 33a19 19 0 1 0 38 0a19 19 0 1 0-38 0ZM60 20C69 27 70 40 61 47C65 38 65 29 60 20Z",
    "M37.5 55H68.5a3.5 3.5 0 0 1 0 7H37.5a3.5 3.5 0 0 1 0-7Z",
    "M43 65H63C64 80 70 90 78 98H28C36 90 42 80 43 65Z",
  ],
});

export const Knight = piece({
  paths: [
    "M27 98C26 83 34 75 42 67C47 62 49 57 48 52C42 57 35 58 30 63C26 68 21 71 15 69C8 67 5 61 7 55C9 49 15 45 18 39C21 32 22 26 28 21C30 19 32 18 34 17L33 5C39 7 44 10 47 14C67 17 82 34 85 58C87 74 83 85 82 98ZM52 24C67 31 76 48 75 78C71 52 64 36 52 24ZM30 33C33 29 38 29 41 32C38 36 33 36 30 33ZM11 59C13 57 15 57 16 59C15 61 12 61 11 59Z",
  ],
});

export const Bishop = piece({
  balls: [[53, 9, 6]],
  paths: [
    "M53 17C58 20 62 24 65 28L52 45L57 49L69 34C72 40 73 46 71 52C69 58 65 62 60 65H46C41 62 37 58 35 52C32 40 40 26 53 17Z",
    "M37.5 68H68.5a3.5 3.5 0 0 1 0 7H37.5a3.5 3.5 0 0 1 0-7Z",
    "M44 78H62C63 86 69 93 76 98H30C37 93 43 86 44 78Z",
  ],
});

export const Rook = piece({
  paths: [
    "M28 16H36a2 2 0 0 1 2 2V26H46V18a2 2 0 0 1 2-2H58a2 2 0 0 1 2 2V26H68V18a2 2 0 0 1 2-2H78a3 3 0 0 1 3 3V38a6 6 0 0 1-6 6H31a6 6 0 0 1-6-6V19a3 3 0 0 1 3-3Z",
    "M35 47H71C71 70 74 86 80 98H26C32 86 35 70 35 47ZM62 52C62 70 65 84 70 93C60 83 57 68 62 52Z",
  ],
});

export const Queen = piece({
  balls: [[14, 30, 6], [33, 18, 6], [53, 12, 7], [73, 18, 6], [92, 30, 6]],
  paths: ["M17 39L34 53L34 27L46 49L53 22L60 49L72 27L72 53L89 39L79 73H27Z", ...ROYAL_STEM],
});

export const King = piece({
  paths: [
    "M49 3H57V11H65V19H57V28H49V19H41V11H49Z",
    "M53 33C60 25 74 24 83 32C92 41 90 54 80 64C77 67 75 70 74 73H32C31 70 29 67 26 64C16 54 14 41 23 32C32 24 46 25 53 33ZM72 35C82 42 80 53 70 64C74 53 76 45 72 35ZM53 43C57 50 57 60 53 67C49 60 49 50 53 43Z",
    ...ROYAL_STEM,
  ],
});
