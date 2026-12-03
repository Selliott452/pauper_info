package com.pauperinfo.archetype

import jakarta.persistence.EntityManager
import jakarta.persistence.PersistenceContext
import org.springframework.stereotype.Service

// An archetype is just a free-text label recorded against a tournament player or a
// casual match - there is no archetype table. Everything here is derived from those
// two schemas.
data class ArchetypeSummary(val name: String)

// One head-to-head matchup: win rate (percent) vs [opponent] over [matches] games.
data class ArchetypeMatchupWeight(val opponent: String, val winrate: Int, val matches: Int)

// One person's record playing this archetype, in tournaments or casual. playerId
// links to their profile (competitor id for tournaments, casual player id for casual);
// null when unknown. winRate is the match win rate (0..1) or null with no matches.
data class ArchetypePlayerRecord(
    val playerId: Int?,
    val name: String,
    val wins: Int,
    val losses: Int,
    val draws: Int,
    val winRate: Double?,
)

data class ArchetypeDetail(
    val name: String,
    // Match win rates (percent) computed from your own recorded tournament and casual
    // matches, with the number of matches behind each. Null when none recorded.
    val tournamentWinrate: Int?,
    val tournamentMatches: Int,
    val casualWinrate: Int?,
    val casualMatches: Int,
    // Who has played this archetype, with their record, in recorded tournaments and
    // casual games. Most matches first.
    val tournamentPlayers: List<ArchetypePlayerRecord>,
    val casualPlayers: List<ArchetypePlayerRecord>,
)

@Service
class ArchetypeQueryService(@PersistenceContext private val entityManager: EntityManager) {

    // Every archetype name recorded anywhere, alphabetically. Names are matched
    // case- and whitespace-insensitively, with the first spelling seen as the label,
    // so "burn" and "Burn " collapse into one entry.
    @Suppress("UNCHECKED_CAST")
    fun list(): List<ArchetypeSummary> {
        val names = entityManager.createNativeQuery(
            """
            SELECT min(btrim(name)) AS label
            FROM (
                SELECT archetype AS name FROM tournament.player
                UNION ALL
                SELECT player1_archetype FROM casual.match
                UNION ALL
                SELECT player2_archetype FROM casual.match
            ) t
            WHERE name IS NOT NULL AND btrim(name) <> ''
            GROUP BY lower(btrim(name))
            ORDER BY label
            """.trimIndent()
        ).resultList as List<String>
        return names.map { ArchetypeSummary(it) }
    }

    // An archetype's own page: your win rates on it and who has played it. Null when
    // the name has never been recorded, so an unknown name 404s rather than rendering
    // an empty page. A name recorded but never played yet resolves, with empty tables.
    fun get(name: String): ArchetypeDetail? {
        if (!isRecorded(name)) return null

        val tournament = recordWinrate(name, tournamentRows(name))
        val casual = recordWinrate(name, casualRows(name))
        return ArchetypeDetail(
            name,
            tournament.first, tournament.second,
            casual.first, casual.second,
            tournamentPlayers(name), casualPlayers(name),
        )
    }

    // Has this archetype been registered by a tournament player or logged on a
    // casual match? Counts registrations, not reported matches.
    private fun isRecorded(name: String): Boolean {
        val count = (entityManager.createNativeQuery(
            """
            SELECT
              (SELECT count(*) FROM tournament.player
               WHERE lower(btrim(archetype)) = lower(:name))
              + (SELECT count(*) FROM casual.match
                 WHERE lower(btrim(player1_archetype)) = lower(:name)
                    OR lower(btrim(player2_archetype)) = lower(:name))
            """.trimIndent()
        ).setParameter("name", name).singleResult as Number).toLong()
        return count > 0
    }

    // Competitors who ran this archetype in recorded tournaments, with their match
    // record while playing it (across every event where they registered it).
    @Suppress("UNCHECKED_CAST")
    private fun tournamentPlayers(name: String): List<ArchetypePlayerRecord> {
        // player row id -> (competitor id, display name) for every registration of this archetype.
        val players = entityManager.createNativeQuery(
            """
            SELECT p.id, p.competitor_id, p.name
            FROM tournament.player p
            WHERE lower(btrim(p.archetype)) = lower(:name)
            """.trimIndent()
        ).setParameter("name", name).resultList as List<Array<Any?>>
        if (players.isEmpty()) return emptyList()

        val playerIds = players.map { (it[0] as Number).toInt() }
        // Group by competitor (falling back to name when there's no linked competitor).
        data class Key(val competitorId: Int?, val name: String)
        val keyByPlayerId = players.associate { row ->
            (row[0] as Number).toInt() to Key((row[1] as Number?)?.toInt(), row[2] as String)
        }

        val matches = entityManager.createNativeQuery(
            """
            SELECT m.player1_id, m.player2_id, m.player1_wins, m.player2_wins
            FROM tournament.match m
            WHERE m.reported = true AND m.player2_id IS NOT NULL
              AND (m.player1_id IN (:ids) OR m.player2_id IN (:ids))
            """.trimIndent()
        ).setParameter("ids", playerIds).resultList as List<Array<Any?>>

        val agg = LinkedHashMap<Key, IntArray>() // [wins, losses, draws]
        for (m in matches) {
            val p1 = (m[0] as Number).toInt()
            val p2 = (m[1] as Number).toInt()
            val p1Wins = (m[2] as Number).toInt()
            val p2Wins = (m[3] as Number).toInt()
            // Attribute the result to whichever side(s) registered this archetype.
            for (id in listOf(p1, p2)) {
                val key = keyByPlayerId[id] ?: continue
                val mine = if (id == p1) p1Wins else p2Wins
                val theirs = if (id == p1) p2Wins else p1Wins
                val b = agg.getOrPut(key) { IntArray(3) }
                when {
                    mine > theirs -> b[0]++
                    mine < theirs -> b[1]++
                    else -> b[2]++
                }
            }
        }
        return agg.entries
            .map { (k, b) -> playerRecord(k.competitorId, k.name, b) }
            .sortedByDescending { it.wins + it.losses + it.draws }
    }

    // Casual players who logged a match on this archetype, with their record on it.
    @Suppress("UNCHECKED_CAST")
    private fun casualPlayers(name: String): List<ArchetypePlayerRecord> {
        val rows = entityManager.createNativeQuery(
            """
            SELECT player1_id, player2_id, player1_archetype, player2_archetype, player1_wins, player2_wins
            FROM casual.match
            WHERE lower(btrim(player1_archetype)) = lower(:name)
               OR lower(btrim(player2_archetype)) = lower(:name)
            """.trimIndent()
        ).setParameter("name", name).resultList as List<Array<Any?>>
        if (rows.isEmpty()) return emptyList()

        val names = entityManager.createNativeQuery("SELECT id, name FROM casual.player")
            .resultList as List<Array<Any?>>
        val nameById = names.associate { (it[0] as Number).toInt() to it[1] as String }

        val agg = LinkedHashMap<Int, IntArray>() // playerId -> [wins, losses, draws]
        for (r in rows) {
            val p1 = (r[0] as Number).toInt()
            val p2 = (r[1] as Number).toInt()
            val a1 = (r[2] as String?)?.trim()
            val a2 = (r[3] as String?)?.trim()
            val p1Wins = (r[4] as Number).toInt()
            val p2Wins = (r[5] as Number).toInt()
            if (a1.equals(name, ignoreCase = true)) tallyCasual(agg, p1, p1Wins, p2Wins)
            if (a2.equals(name, ignoreCase = true)) tallyCasual(agg, p2, p2Wins, p1Wins)
        }
        return agg.entries
            .map { (id, b) -> playerRecord(id, nameById[id] ?: "?", b) }
            .sortedByDescending { it.wins + it.losses + it.draws }
    }

    private fun tallyCasual(agg: LinkedHashMap<Int, IntArray>, id: Int, mine: Int, theirs: Int) {
        val b = agg.getOrPut(id) { IntArray(3) }
        when {
            mine > theirs -> b[0]++
            mine < theirs -> b[1]++
            else -> b[2]++
        }
    }

    private fun playerRecord(playerId: Int?, name: String, b: IntArray): ArchetypePlayerRecord {
        val total = b[0] + b[1] + b[2]
        return ArchetypePlayerRecord(playerId, name, b[0], b[1], b[2], if (total == 0) null else Math.round(b[0] * 1000.0 / total) / 1000.0)
    }

    // Reported tournament matches involving [name] on either side, as rows of
    // (p1 archetype, p2 archetype, p1 game wins, p2 game wins).
    @Suppress("UNCHECKED_CAST")
    private fun tournamentRows(name: String): List<Array<Any?>> =
        entityManager.createNativeQuery(
            """
            SELECT p1.archetype, p2.archetype, m.player1_wins, m.player2_wins
            FROM tournament.match m
            JOIN tournament.player p1 ON p1.id = m.player1_id
            JOIN tournament.player p2 ON p2.id = m.player2_id
            WHERE m.reported = true AND m.player2_id IS NOT NULL
              AND (lower(p1.archetype) = lower(:name) OR lower(p2.archetype) = lower(:name))
            """.trimIndent()
        ).setParameter("name", name).resultList as List<Array<Any?>>

    // Casual matches involving [name] on either side, in the same row shape.
    @Suppress("UNCHECKED_CAST")
    private fun casualRows(name: String): List<Array<Any?>> =
        entityManager.createNativeQuery(
            """
            SELECT player1_archetype, player2_archetype, player1_wins, player2_wins
            FROM casual.match
            WHERE lower(player1_archetype) = lower(:name) OR lower(player2_archetype) = lower(:name)
            """.trimIndent()
        ).setParameter("name", name).resultList as List<Array<Any?>>

    // Match win rate (percent) and match count for [name] over the given rows.
    // Mirrors (both sides the archetype) are skipped since they can't be attributed.
    private fun recordWinrate(name: String, rows: List<Array<Any?>>): Pair<Int?, Int> {
        var wins = 0
        var matches = 0
        for (r in rows) {
            val a1 = (r[0] as String?)?.trim()
            val a2 = (r[1] as String?)?.trim()
            val p1Wins = (r[2] as Number).toInt()
            val p2Wins = (r[3] as Number).toInt()
            val mineIsP1 = a1.equals(name, ignoreCase = true)
            val mineIsP2 = a2.equals(name, ignoreCase = true)
            // Skip mirrors (both sides this archetype) - can't be attributed.
            if (mineIsP1 && mineIsP2) continue
            val mine = if (mineIsP1) p1Wins else p2Wins
            val theirs = if (mineIsP1) p2Wins else p1Wins
            matches++
            if (mine > theirs) wins++
        }
        return if (matches == 0) null to 0 else Math.round(wins * 100.0 / matches).toInt() to matches
    }

    // Per-opponent matchups for an archetype, computed from your own recorded
    // "tournament" or "casual" matches. Sorted by sample size (most matches first).
    fun matchupsFor(name: String, source: String): List<ArchetypeMatchupWeight> = when (source) {
        "tournament" -> opponentMatchups(name, tournamentRows(name))
        "casual" -> opponentMatchups(name, casualRows(name))
        else -> emptyList()
    }

    // Groups recorded match rows by opponent archetype, tallying [name]'s match win
    // rate vs each. Mirrors and rows with no opponent archetype are dropped.
    private fun opponentMatchups(name: String, rows: List<Array<Any?>>): List<ArchetypeMatchupWeight> {
        // opponent -> [wins, matches]
        val agg = LinkedHashMap<String, IntArray>()
        for (r in rows) {
            val a1 = (r[0] as String?)?.trim()
            val a2 = (r[1] as String?)?.trim()
            val p1Wins = (r[2] as Number).toInt()
            val p2Wins = (r[3] as Number).toInt()
            val mineIsP1 = a1.equals(name, ignoreCase = true)
            val opponent = (if (mineIsP1) a2 else a1)?.takeIf { it.isNotEmpty() } ?: continue
            // Skip mirrors (opponent is the same archetype).
            if (opponent.equals(name, ignoreCase = true)) continue
            val mine = if (mineIsP1) p1Wins else p2Wins
            val theirs = if (mineIsP1) p2Wins else p1Wins
            val b = agg.getOrPut(opponent) { IntArray(2) }
            b[1]++
            if (mine > theirs) b[0]++
        }
        return agg.entries
            .map { (opponent, b) -> ArchetypeMatchupWeight(opponent, Math.round(b[0] * 100.0 / b[1]).toInt(), b[1]) }
            .sortedByDescending { it.matches }
    }
}
