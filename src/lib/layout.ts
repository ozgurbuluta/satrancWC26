// Sizes of the page's parts that are worked out, not left to the stylesheet.

interface PanelParts {
  engine: boolean;
  lines: number;
  /** Without a left column the first tab carries the win chance as well. */
  winChance: boolean;
}

/**
 * What the panel under the video needs to show its first tab: the engine's lines and four rows of moves (and the win
 * chance where the tab carries it). The panel is never lower than this. Where the window is too short for the video
 * and this together, the right side runs on down the page instead of squeezing the panel into a strip. The numbers
 * are the heights of the pieces in the stylesheet, in pixels.
 */
export const panelHeight = (o: PanelParts): number => {
  // the engine's card beside the board: its head, a row for each line, and the row that says which move is good
  const engineCard = o.engine ? 58 + o.lines * 39 + 40 : 100;
  // the opening's name and four rows of moves
  return (o.winChance ? 170 : 0) + engineCard + 36 + 140;
};

/**
 * The least the panel is ever given: a row of moves less than it would like. The automatic video height aims for four
 * rows; a window that misses that by a row should not start to scroll for it.
 */
export const panelLeast = (o: PanelParts): number => panelHeight(o) - 46;

/**
 * The video's height when nobody has set it: as tall as its width allows, unless that leaves the first tab less than
 * it needs in the window. Then it is lower, but not below 200 px. Worked out from the room the window gives the column
 * and the settings only, never from what the engine is showing at the moment, so the video does not change size while
 * the engine thinks.
 */
export const automaticVideoHeight = (column: { width: number; height: number }, o: PanelParts): number => {
  const natural = (column.width * 9) / 16;
  // the dropdown row, the tabs, and the gaps between the five parts of the column
  const around = 40 + 48 + 44;
  return Math.round(Math.max(Math.min(200, natural), Math.min(natural, column.height - around - panelHeight(o))));
};
