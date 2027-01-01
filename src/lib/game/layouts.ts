import { shuffleArray } from "./deck";
import type {
  BoardSection,
  Difficulty,
  FairwayGrid,
  FairwayLength,
  HoleSetupLayout,
  TerrainType,
} from "./types";

export const HOLE_SETUP_LAYOUTS: HoleSetupLayout[] = [
  // Amateur (4)
  {
    id: "amateur_a",
    name: "The Split Oak",
    difficulty: "amateur",
    tiles: [
      { row: 4, col: 3, terrain: "tree" },
      { row: 2, col: 1, terrain: "tree" },
      { row: 2, col: 5, terrain: "tree" },
    ],
  },
  {
    id: "amateur_b",
    name: "Bunker Edge",
    difficulty: "amateur",
    tiles: [
      { row: 4, col: 4, terrain: "hazard" },
      { row: 2, col: 2, terrain: "hazard" },
    ],
  },
  {
    id: "amateur_c",
    name: "Shallow Brook",
    difficulty: "amateur",
    tiles: [
      { row: 4, col: 5, terrain: "water" },
      { row: 2, col: 1, terrain: "water" },
      { row: 1, col: 3, terrain: "tree" },
    ],
  },
  {
    id: "amateur_d",
    name: "Open Meadow",
    difficulty: "amateur",
    tiles: [
      { row: 4, col: 2, terrain: "tree" },
      { row: 3, col: 4, terrain: "tree" },
    ],
  },

  // Casual (4)
  {
    id: "casual_a",
    name: "Creek Bend",
    difficulty: "casual",
    tiles: [
      { row: 4, col: 2, terrain: "tree" },
      { row: 4, col: 5, terrain: "water" },
      { row: 3, col: 5, terrain: "water" },
      { row: 2, col: 3, terrain: "tree" },
    ],
  },
  {
    id: "casual_b",
    name: "Twin Guardians",
    difficulty: "casual",
    tiles: [
      { row: 4, col: 1, terrain: "tree" },
      { row: 4, col: 5, terrain: "tree" },
      { row: 3, col: 2, terrain: "tree" },
      { row: 3, col: 4, terrain: "tree" },
    ],
  },
  {
    id: "casual_c",
    name: "Sand Trap Alley",
    difficulty: "casual",
    tiles: [
      { row: 4, col: 2, terrain: "hazard" },
      { row: 4, col: 4, terrain: "hazard" },
      { row: 3, col: 3, terrain: "tree" },
      { row: 2, col: 4, terrain: "hazard" },
    ],
  },
  {
    id: "casual_d",
    name: "Outbound Drift",
    difficulty: "casual",
    tiles: [
      { row: 4, col: 1, terrain: "ob" },
      { row: 3, col: 1, terrain: "ob" },
      { row: 3, col: 4, terrain: "tree" },
      { row: 2, col: 4, terrain: "tree" },
    ],
  },

  // Veteran (4)
  {
    id: "veteran_a",
    name: "Island Gate",
    difficulty: "veteran",
    tiles: [
      { row: 4, col: 1, terrain: "hazard" },
      { row: 4, col: 3, terrain: "tree" },
      { row: 4, col: 5, terrain: "hazard" },
      { row: 3, col: 2, terrain: "tree" },
      { row: 3, col: 4, terrain: "tree" },
      { row: 2, col: 4, terrain: "water" },
      { row: 2, col: 5, terrain: "water" },
    ],
  },
  {
    id: "veteran_b",
    name: "Dogleg Pinch",
    difficulty: "veteran",
    tiles: [
      { row: 4, col: 1, terrain: "ob" },
      { row: 4, col: 2, terrain: "ob" },
      { row: 3, col: 1, terrain: "ob" },
      { row: 3, col: 4, terrain: "tree" },
      { row: 2, col: 3, terrain: "tree" },
      { row: 2, col: 5, terrain: "hazard" },
    ],
  },
  {
    id: "veteran_c",
    name: "River Crossing",
    difficulty: "veteran",
    tiles: [
      { row: 4, col: 1, terrain: "water" },
      { row: 4, col: 2, terrain: "water" },
      { row: 4, col: 4, terrain: "water" },
      { row: 4, col: 5, terrain: "water" },
      { row: 3, col: 3, terrain: "tree" },
      { row: 2, col: 2, terrain: "hazard" },
      { row: 2, col: 4, terrain: "hazard" },
    ],
  },
  {
    id: "veteran_d",
    name: "Staggered Woods",
    difficulty: "veteran",
    tiles: [
      { row: 5, col: 2, terrain: "tree" },
      { row: 4, col: 4, terrain: "tree" },
      { row: 3, col: 2, terrain: "tree" },
      { row: 3, col: 4, terrain: "tree" },
      { row: 2, col: 3, terrain: "tree" },
    ],
  },

  // Pro (4)
  {
    id: "pro_a",
    name: "Death Island",
    difficulty: "pro",
    tiles: [
      { row: 5, col: 1, terrain: "water" },
      { row: 5, col: 5, terrain: "water" },
      { row: 4, col: 1, terrain: "water" },
      { row: 4, col: 2, terrain: "tree" },
      { row: 4, col: 4, terrain: "tree" },
      { row: 4, col: 5, terrain: "water" },
      { row: 3, col: 3, terrain: "hazard" },
      { row: 2, col: 1, terrain: "ob" },
      { row: 2, col: 5, terrain: "ob" },
    ],
  },
  {
    id: "pro_b",
    name: "Needle's Eye",
    difficulty: "pro",
    tiles: [
      { row: 5, col: 2, terrain: "tree" },
      { row: 5, col: 4, terrain: "tree" },
      { row: 4, col: 2, terrain: "ob" },
      { row: 4, col: 4, terrain: "ob" },
      { row: 3, col: 1, terrain: "tree" },
      { row: 3, col: 3, terrain: "tree" },
      { row: 3, col: 5, terrain: "tree" },
      { row: 2, col: 2, terrain: "hazard" },
      { row: 2, col: 4, terrain: "hazard" },
    ],
  },
  {
    id: "pro_c",
    name: "The Gauntlet",
    difficulty: "pro",
    tiles: [
      { row: 5, col: 1, terrain: "ob" },
      { row: 5, col: 3, terrain: "tree" },
      { row: 5, col: 5, terrain: "ob" },
      { row: 4, col: 1, terrain: "tree" },
      { row: 4, col: 5, terrain: "tree" },
      { row: 3, col: 3, terrain: "water" },
      { row: 2, col: 1, terrain: "tree" },
      { row: 2, col: 3, terrain: "hazard" },
      { row: 2, col: 5, terrain: "tree" },
    ],
  },
  {
    id: "pro_d",
    name: "Tight S-Bend",
    difficulty: "pro",
    tiles: [
      { row: 5, col: 1, terrain: "ob" },
      { row: 5, col: 2, terrain: "ob" },
      { row: 5, col: 4, terrain: "tree" },
      { row: 4, col: 1, terrain: "ob" },
      { row: 4, col: 4, terrain: "hazard" },
      { row: 3, col: 2, terrain: "tree" },
      { row: 3, col: 4, terrain: "tree" },
      { row: 2, col: 2, terrain: "hazard" },
      { row: 2, col: 5, terrain: "water" },
      { row: 1, col: 4, terrain: "water" },
      { row: 1, col: 5, terrain: "water" },
    ],
  },
];

export function coordKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function getTerrainAt(
  fairway: FairwayGrid,
  row: number,
  col: number,
): TerrainType {
  if (col < 1 || col > fairway.cols || row < 1 || row > fairway.totalRows) {
    return "ob";
  }
  return fairway.tiles[coordKey(row, col)] ?? "open";
}

export function buildFairway(
  difficulty: Difficulty,
  boards: FairwayLength,
): FairwayGrid {
  const pool = HOLE_SETUP_LAYOUTS.filter((l) => l.difficulty === difficulty);
  const chosen = shuffleArray(pool).slice(0, boards);
  const totalRows = boards * 5;
  const tiles: Record<string, TerrainType> = {};
  const sections: BoardSection[] = [];

  for (let b = 0; b < boards; b++) {
    const layout = chosen[b];
    const startRow = b * 5 + 1;
    const endRow = startRow + 4;
    sections.push({
      boardIndex: b,
      layoutId: layout.id,
      layoutName: layout.name,
      startRow,
      endRow,
    });

    const isFirst = b === 0;
    const isLast = b === boards - 1;

    for (const tile of layout.tiles) {
      // Keep entry (local row 1, col 3) and exit (local row 5, col 3) center squares clear on first and last boards.
      if ((isFirst || isLast) && tile.col === 3 && (tile.row === 1 || tile.row === 5)) {
        continue;
      }
      const globalRow = b * 5 + tile.row;
      tiles[coordKey(globalRow, tile.col)] = tile.terrain;
    }
  }

  tiles[coordKey(1, 3)] = "tee";
  tiles[coordKey(totalRows, 3)] = "basket";

  return {
    boards,
    totalRows,
    cols: 5,
    sections,
    tiles,
    tee: { row: 1, col: 3 },
    basket: { row: totalRows, col: 3 },
  };
}
