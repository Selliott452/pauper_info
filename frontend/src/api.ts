// Base URL for the API. Empty in dev (same-origin via the Vite proxy); set to
// the Cloud Run URL at build time (VITE_API_BASE_URL) for the GitHub Pages build.
export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "";

// --- Fetch helpers --------------------------------------------------------------
// Every endpoint goes through one of these so error handling, headers, and JSON
// parsing live in exactly one place.

async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

// GET that treats 404 as "no such resource" (null) rather than an error.
async function apiGetOrNull<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API_BASE}${path}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

// POST/PUT/PATCH/DELETE that returns a JSON body. The server's response text (if
// any) is used as the error message, falling back to the status code.
async function apiSend<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.text()) || `API error ${res.status}`);
  return res.json();
}

// DELETE/action with no response body.
async function apiSendVoid(method: string, path: string): Promise<void> {
  const res = await fetch(`${API_BASE}${path}`, { method });
  if (!res.ok) throw new Error(`API error ${res.status}`);
}

// Fire-and-forget request to keep the Cloud Run instance warm; failures are ignored
// since nothing depends on the response (see KeepAlive.tsx).
export function pingApi(): void {
  fetch(`${API_BASE}/api/ping`).catch(() => {});
}

// --- Archetypes -----------------------------------------------------------------

// An archetype name recorded against a tournament player or a casual match.
export interface ArchetypeSummary {
  name: string;
}

export interface ArchetypeMatchupWeight {
  opponent: string;
  winrate: number;
  matches: number;
}

export interface ArchetypePlayerRecord {
  playerId: number | null;
  name: string;
  wins: number;
  losses: number;
  draws: number;
  winRate: number | null;
}

export interface ArchetypeDetail {
  name: string;
  tournamentWinrate: number | null;
  tournamentMatches: number;
  casualWinrate: number | null;
  casualMatches: number;
  tournamentPlayers: ArchetypePlayerRecord[];
  casualPlayers: ArchetypePlayerRecord[];
}

export function fetchArchetypes(): Promise<ArchetypeSummary[]> {
  return apiGet(`/api/archetypes`);
}

export function fetchArchetype(name: string): Promise<ArchetypeDetail | null> {
  return apiGetOrNull(`/api/archetypes/${encodeURIComponent(name)}`);
}

export type MatchupSource = "tournament" | "casual";

// Per-opponent matchups for an archetype from one of your own match sources.
export function fetchArchetypeMatchups(name: string, source: MatchupSource): Promise<ArchetypeMatchupWeight[]> {
  return apiGet(`/api/archetypes/${encodeURIComponent(name)}/matchups?source=${source}`);
}

// --- Metagame breakdowns --------------------------------------------------------

// One archetype's slice of the recorded-tournament metagame.
export interface ArchetypeMetagameRow {
  archetype: string;
  players: number;
  share: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number | null;
}

// Archetype representation + match record across all recorded tournaments.
export function fetchTournamentMetagame(): Promise<ArchetypeMetagameRow[]> {
  return apiGet(`/api/matchups/tournament-metagame`);
}

// Same breakdown over recorded casual matches (representation by appearances).
export function fetchCasualMetagame(): Promise<ArchetypeMetagameRow[]> {
  return apiGet(`/api/matchups/casual-metagame`);
}

// --- Swiss tournament manager (separate from the metagame stats above) ----------

export interface TournamentSummary {
  id: number;
  name: string;
  date: string | null;
  status: string;
  playerCount: number;
  currentRound: number;
}

export interface PlayerStanding {
  rank: number;
  playerId: number;
  competitorId: number | null;
  name: string;
  archetype: string | null;
  deckUrl: string | null;
  dropped: boolean;
  matchPoints: number;
  wins: number;
  losses: number;
  draws: number;
  omwp: number;
  gwp: number;
  ogwp: number;
}

export interface MatchView {
  matchId: number;
  player1Id: number;
  player1Name: string;
  player2Id: number | null;
  player2Name: string | null;
  player1Wins: number;
  player2Wins: number;
  draws: number;
  reported: boolean;
  bye: boolean;
}

export interface RoundView {
  id: number;
  number: number;
  matches: MatchView[];
  // Timer state: timerEndsAt (ISO) is set while running, timerRemainingSeconds
  // while paused; both null when the timer hasn't been started.
  timerEndsAt: string | null;
  timerRemainingSeconds: number | null;
}

export interface TournamentDetail {
  id: number;
  name: string;
  date: string | null;
  status: string;
  currentRound: number;
  roundMinutes: number | null;
  canPair: boolean;
  standings: PlayerStanding[];
  roundViews: RoundView[];
}

export function fetchTournaments(): Promise<TournamentSummary[]> {
  return apiGet(`/api/tournaments`);
}

export function fetchTournament(id: number): Promise<TournamentDetail> {
  return apiGet(`/api/tournaments/${id}`);
}

export function createTournament(body: { name: string; players: string[]; date?: string; roundMinutes?: number | null }) {
  return apiSend<TournamentDetail>("POST", `/api/tournaments`, body);
}

export function updateTournament(id: number, body: { name: string; date: string | null; roundMinutes: number | null }) {
  return apiSend<TournamentDetail>("PATCH", `/api/tournaments/${id}`, body);
}

export type TimerAction = "start" | "pause" | "resume" | "reset";

export function roundTimer(id: number, roundId: number, action: TimerAction) {
  return apiSend<TournamentDetail>("POST", `/api/tournaments/${id}/rounds/${roundId}/timer/${action}`);
}

export function pairRound(id: number) {
  return apiSend<TournamentDetail>("POST", `/api/tournaments/${id}/pair`);
}

export function completeTournament(id: number) {
  return apiSend<TournamentDetail>("POST", `/api/tournaments/${id}/complete`);
}

export function reopenTournament(id: number) {
  return apiSend<TournamentDetail>("POST", `/api/tournaments/${id}/reopen`);
}

export function addRound(id: number) {
  return apiSend<TournamentDetail>("POST", `/api/tournaments/${id}/rounds`);
}

export function addMatch(id: number, roundId: number, body: { player1Id: number; player2Id: number | null }) {
  return apiSend<TournamentDetail>("POST", `/api/tournaments/${id}/rounds/${roundId}/matches`, body);
}

export function deleteMatch(id: number, matchId: number) {
  return apiSend<TournamentDetail>("DELETE", `/api/tournaments/${id}/matches/${matchId}`);
}

export function deleteRound(id: number, roundId: number) {
  return apiSend<TournamentDetail>("DELETE", `/api/tournaments/${id}/rounds/${roundId}`);
}

export function reportResult(
  id: number,
  matchId: number,
  body: { player1Wins: number; player2Wins: number; draws: number },
) {
  return apiSend<TournamentDetail>("POST", `/api/tournaments/${id}/matches/${matchId}`, body);
}

export function addPlayer(id: number, name: string) {
  return apiSend<TournamentDetail>("POST", `/api/tournaments/${id}/players`, { name });
}

export function removePlayer(id: number, playerId: number) {
  return apiSend<TournamentDetail>("DELETE", `/api/tournaments/${id}/players/${playerId}`);
}

export function dropPlayer(id: number, playerId: number) {
  return apiSend<TournamentDetail>("POST", `/api/tournaments/${id}/players/${playerId}/drop`);
}

export function rejoinPlayer(id: number, playerId: number) {
  return apiSend<TournamentDetail>("POST", `/api/tournaments/${id}/players/${playerId}/rejoin`);
}

export function updatePlayer(
  id: number,
  playerId: number,
  body: { name?: string; archetype: string | null; deckUrl: string | null },
) {
  return apiSend<TournamentDetail>("PATCH", `/api/tournaments/${id}/players/${playerId}`, body);
}

export function deleteTournament(id: number): Promise<void> {
  return apiSendVoid("DELETE", `/api/tournaments/${id}`);
}

// --- Competitors (persistent players tracked across tournaments) ----------------

export interface CompetitorSummary {
  id: number;
  name: string;
  events: number;
  wins: number;
  losses: number;
  draws: number;
  gameWins: number;
  gameLosses: number;
  gameDraws: number;
  matchWinPct: number;
  gameWinPct: number;
}

export interface CompetitorEventResult {
  eventId: number;
  eventName: string;
  rank: number;
  players: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface ArchetypeRecord {
  archetype: string | null;
  wins: number;
  losses: number;
  draws: number;
  gameWins: number;
  gameLosses: number;
  gameDraws: number;
}

export interface OpponentRecord {
  opponentId: number | null;
  opponentName: string;
  wins: number;
  losses: number;
  draws: number;
  gameWins: number;
  gameLosses: number;
  gameDraws: number;
}

export interface CompetitorDetail {
  id: number;
  name: string;
  events: number;
  wins: number;
  losses: number;
  draws: number;
  gameWins: number;
  gameLosses: number;
  gameDraws: number;
  matchWinPct: number;
  gameWinPct: number;
  results: CompetitorEventResult[];
  archetypesPlayed: ArchetypeRecord[];
  vsPlayers: OpponentRecord[];
  vsArchetypes: ArchetypeRecord[];
}

export function fetchCompetitors(): Promise<CompetitorSummary[]> {
  return apiGet(`/api/competitors`);
}

export function fetchCompetitor(id: number): Promise<CompetitorDetail> {
  return apiGet(`/api/competitors/${id}`);
}

// Outcome of resolving a competitor identifier (numeric id, name slug, or partial name).
// competitorId set => a unique match; otherwise candidates lists the ambiguous matches
// (empty => no such competitor).
export interface CompetitorResolution {
  competitorId: number | null;
  candidates: CompetitorSummary[];
}

// Resolves "1", "josh-e", or "josh" to a single competitor or a list of candidates.
export function resolveCompetitor(identifier: string): Promise<CompetitorResolution> {
  return apiGet(`/api/competitors/resolve/${encodeURIComponent(identifier)}`);
}

export function createCompetitor(name: string): Promise<CompetitorSummary> {
  return apiSend("POST", `/api/competitors`, { name });
}

// Renames a competitor (their persistent career identity); the backend also syncs
// the name copy stored on every tournament they've played in.
export function renameCompetitor(id: number, name: string): Promise<CompetitorDetail> {
  return apiSend("PATCH", `/api/competitors/${id}`, { name });
}

// --- Casual 1-on-1 matches (separate from tournaments and metagame) -------------

export interface CasualMatchView {
  id: number;
  player1Id: number;
  player1Name: string;
  player2Id: number;
  player2Name: string;
  player1Wins: number;
  player2Wins: number;
  draws: number;
  player1Archetype: string | null;
  player2Archetype: string | null;
  player1DeckUrl: string | null;
  player2DeckUrl: string | null;
  date: string | null;
  notes: string | null;
}

export interface CasualPlayerSummary {
  id: number;
  name: string;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  matchWinPct: number;
}

export interface CasualPlayerDetail {
  id: number;
  name: string;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  matchWinPct: number;
  gameWinPct: number;
  archetypesPlayed: ArchetypeRecord[];
  vsPlayers: OpponentRecord[];
  vsArchetypes: ArchetypeRecord[];
  matchHistory: CasualMatchView[];
}

export interface CreateCasualMatch {
  player1: string;
  player2: string;
  player1Wins: number;
  player2Wins: number;
  draws: number;
  player1Archetype?: string | null;
  player2Archetype?: string | null;
  player1DeckUrl?: string | null;
  player2DeckUrl?: string | null;
  date?: string | null;
  notes?: string | null;
}

export function fetchCasualLeaderboard(): Promise<CasualPlayerSummary[]> {
  return apiGet(`/api/casual/players`);
}

export function createCasualPlayer(name: string): Promise<CasualPlayerSummary> {
  return apiSend("POST", `/api/casual/players`, { name });
}

export function fetchCasualPlayerNames(): Promise<string[]> {
  return apiGet(`/api/casual/players/names`);
}

export function fetchCasualPlayer(id: number): Promise<CasualPlayerDetail> {
  return apiGet(`/api/casual/players/${id}`);
}

export function renameCasualPlayer(id: number, name: string): Promise<CasualPlayerDetail> {
  return apiSend("PATCH", `/api/casual/players/${id}`, { name });
}

// Outcome of resolving a player identifier (numeric id, name slug, or partial name).
// playerId set => a unique match; otherwise candidates lists the ambiguous matches
// (empty => no such player).
export interface CasualPlayerResolution {
  playerId: number | null;
  candidates: CasualPlayerSummary[];
}

// Resolves "1", "josh-e", or "josh" to a single player or a list of candidates.
export function resolveCasualPlayer(identifier: string): Promise<CasualPlayerResolution> {
  return apiGet(`/api/casual/players/resolve/${encodeURIComponent(identifier)}`);
}

export function fetchCasualMatches(): Promise<CasualMatchView[]> {
  return apiGet(`/api/casual/matches`);
}

export function createCasualMatch(body: CreateCasualMatch): Promise<CasualMatchView> {
  return apiSend("POST", `/api/casual/matches`, body);
}

export function updateCasualMatch(id: number, body: CreateCasualMatch): Promise<CasualMatchView> {
  return apiSend("PUT", `/api/casual/matches/${id}`, body);
}

export function deleteCasualMatch(id: number): Promise<void> {
  return apiSendVoid("DELETE", `/api/casual/matches/${id}`);
}
