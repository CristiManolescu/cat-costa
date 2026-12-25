-- Tables of the D1 database cat-costa-stats (already created there).
CREATE TABLE IF NOT EXISTS games (
  day TEXT NOT NULL,
  screen TEXT NOT NULL,
  category TEXT NOT NULL,
  mode TEXT NOT NULL,
  started INTEGER NOT NULL DEFAULT 0,
  finished INTEGER NOT NULL DEFAULT 0,
  players INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, screen, category, mode)
);
CREATE VIEW IF NOT EXISTS monthly AS
  SELECT substr(day, 1, 7) AS month, SUM(started) AS started, SUM(finished) AS finished, SUM(players) AS players,
    ROUND(1.0 * SUM(players) / MAX(SUM(started), 1), 1) AS players_per_game
  FROM games GROUP BY 1 ORDER BY 1 DESC;
