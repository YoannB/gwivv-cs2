// Version of the game, for its players: the host can tell a tab left open that a newer one is out.
// Bump it with every game change a player can notice. Independent from RULES_VERSION and
// BOARD_SEASON (core/config.ts): bumping it resets no board, no saved best and no share link.
// Alone in its file so a host can read it without loading the game.
export const GAME_VERSION = "1.0.0";
