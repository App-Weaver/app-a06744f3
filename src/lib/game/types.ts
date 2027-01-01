export type Difficulty = "amateur" | "casual" | "veteran" | "pro";
export type AiDifficulty = "easy" | "medium" | "hard";
export type RoundLength = 3 | 9;
export type FairwayLength = 3 | 4;

export type TerrainType =
  | "open"
  | "tree"
  | "water"
  | "hazard"
  | "ob"
  | "tee"
  | "basket";

export type StepDirection = "F" | "B" | "L" | "R" | "FL" | "FR";

export type CardTier =
  | "distance"
  | "fairway"
  | "midrange"
  | "putter"
  | "effect";

export type EffectKind =
  | "sky_shot"
  | "run_up"
  | "skip_shot"
  | "tailwind"
  | "clean_mulligan"
  | "flip_card";

export type TailwindMode = "distance" | "ignore_hazard";

export type PutterStyle =
  | "none"
  | "omni_1"
  | "omni_2"
  | "omni_3"
  | "curve_left"
  | "curve_right";

export interface CardDefinition {
  defId: string;
  name: string;
  tier: CardTier;
  qty: number;
  description: string;
  steps?: StepDirection[];
  putterStyle?: PutterStyle;
  effectKind?: EffectKind;
}

export interface CardInstance {
  uid: string;
  defId: string;
}

export interface GridCoord {
  row: number; // 1..totalRows (1 = bottom Tee Pad, totalRows = top Basket)
  col: number; // 1..5 (1 = left, 5 = right)
}

export interface LayoutTile {
  row: number; // 1..5 local
  col: number; // 1..5
  terrain: "tree" | "water" | "hazard" | "ob";
}

export interface HoleSetupLayout {
  id: string;
  name: string;
  difficulty: Difficulty;
  tiles: LayoutTile[];
}

export interface BoardSection {
  boardIndex: number; // 0-based from tee to basket
  layoutId: string;
  layoutName: string;
  startRow: number; // 1, 6, 11, 16
  endRow: number; // 5, 10, 15, 20
}

export interface FairwayGrid {
  boards: FairwayLength;
  totalRows: number; // 15 or 20
  cols: 5;
  sections: BoardSection[];
  tiles: Record<string, TerrainType>; // key: `${row},${col}`
  tee: GridCoord;
  basket: GridCoord;
}

export interface PathStepTrace {
  coord: GridCoord;
  inBounds: boolean;
  terrain: TerrainType;
  blockedByTree?: boolean;
  ignoredTree?: boolean;
}

export interface ThrowResolution {
  start: GridCoord;
  steps: PathStepTrace[];
  finalCoord: GridCoord;
  rawEndCoord: GridCoord;
  blockedByTree: boolean;
  treeCoord?: GridCoord;
  penalty: 0 | 1;
  penaltyReason?: "water" | "ob" | "hazard";
  hazardNegated?: boolean;
  holedOut: boolean;
  totalStrokeCost: 1 | 2;
  chosenDirection?: "F" | "B" | "L" | "R";
  chosenDistance?: number;
  chosenCurveSteps?: StepDirection[];
}

export interface PutterOption {
  id: string;
  label: string;
  steps: StepDirection[];
  direction?: "F" | "B" | "L" | "R";
  distance?: number;
  resolution: ThrowResolution;
}

export interface DiscColorOption {
  id: string;
  name: string;
  hex: string;
  ring: string;
  text: string;
}

export const DISC_COLORS: DiscColorOption[] = [
  { id: "coral", name: "Coral", hex: "#F97316", ring: "#FFEDD5", text: "#FFFFFF" },
  { id: "sky", name: "Sky", hex: "#0284C7", ring: "#E0F2FE", text: "#FFFFFF" },
  { id: "berry", name: "Berry", hex: "#DB2777", ring: "#FCE7F3", text: "#FFFFFF" },
  { id: "gold", name: "Sunburst", hex: "#CA8A04", ring: "#FEF9C3", text: "#FFFFFF" },
  { id: "violet", name: "Violet", hex: "#7C3AED", ring: "#EDE9FE", text: "#FFFFFF" },
  { id: "lime", name: "Chartreuse", hex: "#65A30D", ring: "#ECFCCB", text: "#FFFFFF" },
];

export interface PlayerState {
  id: string;
  name: string;
  colorId: string;
  isBot: boolean;
  isHost: boolean;
  position: GridCoord;
  hand: CardInstance[];
  handCount: number;
  throwsPile: CardInstance[];
  holedOut: boolean;
  holeStrokes: number[]; // index 0 = hole 1
  currentHoleStrokes: number;
  connected?: boolean;
}

export interface PlayLogEntry {
  id: string;
  hole: number;
  playerId: string;
  playerName: string;
  colorId: string;
  action: "throw" | "redraw" | "clean_mulligan" | "hole_out";
  summary: string;
  strokeDelta: number;
  penaltyReason?: "water" | "ob" | "hazard";
  blockedByTree?: boolean;
  holedOut?: boolean;
  timestamp: number;
}

export interface MatchSettings {
  roundLength: RoundLength;
  fairwayLength: FairwayLength;
  difficulty: Difficulty;
  aiDifficulty: AiDifficulty;
}

export type MatchPhase = "lobby" | "playing" | "hole_complete" | "match_complete";

export interface MatchState {
  roomCode: string | null;
  mode: "solo" | "multiplayer";
  phase: MatchPhase;
  settings: MatchSettings;
  holeNumber: number; // 1..roundLength
  fairway: FairwayGrid;
  players: PlayerState[];
  activePlayerIndex: number;
  deck: CardInstance[];
  discardPile: CardInstance[];
  log: PlayLogEntry[];
  lastThrowTrace?: {
    playerId: string;
    playerName: string;
    colorId: string;
    cardName: string;
    effectName?: string;
    resolution: ThrowResolution;
    timestamp: number;
  } | null;
  version: number;
}

export interface CareerMastery {
  displayName: string;
  roundsCompleted: number;
  holesCompleted: number;
  totalThrows: number;
  holeOuts: number;
  bestRound3: Partial<Record<Difficulty, number>>;
  bestRound9: Partial<Record<Difficulty, number>>;
  clearedDifficulties: Difficulty[];
  unlockedStamps: string[];
}
